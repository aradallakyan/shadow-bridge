/**
 * Development-only level editor for Shadow Bridge.
 *  - paints tokens, resizes grids, sets start/goal, edits extra fields as JSON
 *  - runs the game's solver (same rules as the game) and shows the solution
 *  - imports / exports / copies level JSON, keeps drafts in localStorage
 *  - instant playtest: mounts the real game shell with the draft level
 */
import '@/styles/base.css';
import { AudioManager } from '@/core/audio/AudioManager';
import type { GameDefinition, PuzzleGame } from '@/core/engine/GameInterface';
import { encodeSolution, replaySolution, solveLevel } from '@/core/game/GameLogic';
import type { GameToolkit } from '@/core/game/GameToolkit';
import { PlatformManager } from '@/platforms/core/PlatformManager';
import { readPlatformConfig } from '@/platforms/core/PlatformConfig';
import { WebAdapter } from '@/platforms/web';
import { validateBaseLevels, type BaseLevelDefinition } from '@/core/puzzle/LevelValidator';
import { SettingsStore } from '@/core/storage/SettingsStore';
import { StorageManager } from '@/core/storage/StorageManager';

import { shadowBridgeToolkit } from '@/game/toolkit';

const TOOLKITS: GameToolkit[] = [shadowBridgeToolkit as unknown as GameToolkit];

const GAME_LOADERS: Record<string, () => Promise<{ definition: GameDefinition }>> = {
  'shadow-bridge': () => import('@/game/index'),
};

type Level = BaseLevelDefinition & Record<string, unknown>;

const root = document.getElementById('editor')!;
let kit = TOOLKITS[0];
let level: Level = newLevel(kit);
let brush = kit.palette[0].token;
let painting = false;

function newLevel(k: GameToolkit, w = 6, h = 5): Level {
  const grid = Array.from({ length: h }, () => Array.from({ length: w }, () => k.emptyToken));
  const singles = k.requiredSingle.map((r) => r.token);
  singles.forEach((t, i) => {
    grid[Math.min(h - 1, i * (h - 1))][i === 0 ? 0 : w - 1] = t;
  });
  return { id: `${k.idPrefix}draft`, name: 'Draft', difficulty: 'medium', grid, ...(k.levelDefaults ?? {}) };
}

function draftsKey(): string {
  return `pd-editor:drafts:${kit.id}`;
}
function loadDrafts(): Level[] {
  try {
    return JSON.parse(localStorage.getItem(draftsKey()) ?? '[]') as Level[];
  } catch {
    return [];
  }
}
function saveDrafts(drafts: Level[]): void {
  localStorage.setItem(draftsKey(), JSON.stringify(drafts));
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else el.setAttribute(k, String(v));
  }
  el.append(...children);
  return el;
}

const status = h('div', { class: 'status', text: 'Ready.' });
const jsonArea = h('textarea', { spellcheck: 'false' });
const gridEl = h('div', { class: 'grid' });
const paletteEl = h('div', { class: 'palette' });
const draftsEl = h('div', { class: 'drafts' });

function render(): void {
  root.innerHTML = '';
  root.className = 'editor';
  const gameSelect = h('select', {
    onchange: (e: Event) => {
      kit = TOOLKITS.find((k) => k.id === (e.target as HTMLSelectElement).value)!;
      level = newLevel(kit);
      brush = kit.palette[0].token;
      render();

    },
  });
  for (const k of TOOLKITS) gameSelect.append(h('option', { value: k.id, text: k.title, ...(k.id === kit.id ? { selected: '' } : {}) }));

  const widthInput = h('input', { type: 'number', min: '1', max: '16', value: String(level.grid[0].length) });
  const heightInput = h('input', { type: 'number', min: '1', max: '16', value: String(level.grid.length) });
  const resize = (): void => {
    const w = Number(widthInput.value);
    const hh = Number(heightInput.value);
    level.grid = Array.from({ length: hh }, (_, z) => Array.from({ length: w }, (_, x) => level.grid[z]?.[x] ?? kit.emptyToken));
    refresh();
  };
  widthInput.addEventListener('change', resize);
  heightInput.addEventListener('change', resize);

  paletteEl.innerHTML = '';
  for (const p of kit.palette) {
    paletteEl.append(
      h(
        'button',
        {
          class: p.token === brush ? 'is-active' : '',
          onclick: () => {
            brush = p.token;
            render();
          },
        },
        h('span', { class: 'swatch', style: `background:${p.color}` }),
        `${p.token} ${p.label}`,
      ),
    );
  }

  const left = h(
    'div',
    { class: 'panel' },
    h('h2', { text: 'Game' }),
    gameSelect,
    h('h2', { text: 'Grid' }),
    h('div', { class: 'row' }, h('label', {}, 'Width', widthInput), h('label', {}, 'Height', heightInput)),
    h('h2', { text: 'Brush' }),
    paletteEl,
    h('p', { class: 'hint', text: 'Click or drag to paint. Right-click erases (empty token). Tokens with channels/heights (B1, D1, P3) can be typed in the JSON panel.' }),
    h('h2', { text: 'Drafts (local)' }),
    draftsEl,
    h(
      'div',
      { class: 'row' },
      h('button', {
        text: 'Save draft',
        onclick: () => {
          const drafts = loadDrafts().filter((d) => d.id !== level.id);
          drafts.push(JSON.parse(JSON.stringify(level)) as Level);
          saveDrafts(drafts);
          refreshDrafts();
          say(`Saved draft ${level.id}`);
        },
      }),
      h('button', {
        text: 'New level',
        onclick: () => {
          level = newLevel(kit);
          refresh();
        },
      }),
    ),
  );

  const center = h('div', { class: 'panel' }, h('h2', { text: 'Board (north is up)' }), gridEl, status);

  const right = h(
    'div',
    { class: 'panel' },
    h('h2', { text: 'Level JSON' }),
    jsonArea,
    h(
      'div',
      { class: 'row' },
      h('button', { text: 'Apply JSON', onclick: applyJson }),
      h('button', {
        text: 'Copy JSON',
        onclick: () => {
          void navigator.clipboard.writeText(JSON.stringify(level, null, 2));
          say('Copied level JSON to clipboard.');
        },
      }),
    ),
    h(
      'div',
      { class: 'row' },
      h('button', {
        text: 'Import file',
        onclick: () => {
          const input = h('input', { type: 'file', accept: 'application/json' });
          input.addEventListener('change', async () => {
            const file = input.files?.[0];
            if (!file) return;
            const parsed = JSON.parse(await file.text());
            level = (Array.isArray(parsed) ? parsed[0] : parsed) as Level;
            refresh();
          });
          input.click();
        },
      }),
      h('button', {
        text: 'Export file',
        onclick: () => {
          const blob = new Blob([JSON.stringify(level, null, 2)], { type: 'application/json' });
          const a = h('a', { href: URL.createObjectURL(blob), download: `${level.id}.json` });
          a.click();
        },
      }),
    ),
    h('h2', { text: 'Verify' }),
    h('div', { class: 'row' }, h('button', { text: 'Validate', onclick: validate }), h('button', { text: 'Solve', onclick: solve })),
    h('button', { class: 'primary', text: 'Playtest', onclick: () => void playtest() }),
  );
  root.append(left, center, right);
  refresh();
  refreshDrafts();
}

function refresh(): void {
  jsonArea.value = JSON.stringify(level, null, 2);
  const w = level.grid[0]?.length ?? 0;
  gridEl.style.gridTemplateColumns = `repeat(${w}, 44px)`;
  gridEl.innerHTML = '';
  const colorOf = (token: string): string => kit.palette.find((p) => p.token === token || p.token === token.charAt(0))?.color ?? '#333';
  level.grid.forEach((row, z) =>
    row.forEach((token, x) => {
      const cell = h('div', { class: `cell ${token.startsWith('S') ? 'is-start' : ''} ${token.startsWith('G') ? 'is-goal' : ''}`, text: token, style: `background:${colorOf(token)}` });
      const paint = (erase: boolean): void => {
        const t = erase ? kit.emptyToken : brush;
        if (kit.requiredSingle.some((r) => r.token === t)) {
          level.grid = level.grid.map((r) => r.map((c) => (c === t ? kit.emptyToken : c)));
        }
        level.grid[z][x] = t;
        refresh();
      };
      cell.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        painting = true;
        paint(e.button === 2);
      });
      cell.addEventListener('pointerenter', (e) => {
        if (painting) paint((e as PointerEvent).buttons === 2);
      });
      cell.addEventListener('contextmenu', (e) => e.preventDefault());
      gridEl.append(cell);
    }),
  );
}
window.addEventListener('pointerup', () => (painting = false));

function refreshDrafts(): void {
  draftsEl.innerHTML = '';
  for (const d of loadDrafts()) {
    draftsEl.append(
      h(
        'div',
        { class: 'row' },
        h('button', {
          text: `${d.id} · ${d.name}`,
          onclick: () => {
            level = JSON.parse(JSON.stringify(d)) as Level;
            refresh();
          },
        }),
        h('button', {
          text: '✕',
          style: 'flex:0 0 auto',
          onclick: () => {
            saveDrafts(loadDrafts().filter((x) => x.id !== d.id));
            refreshDrafts();
          },
        }),
      ),
    );
  }
}

function say(text: string): void {
  status.textContent = text;
}

function applyJson(): void {
  try {
    level = JSON.parse(jsonArea.value) as Level;
    refresh();
    say('JSON applied.');
  } catch (err) {
    say(`Invalid JSON: ${(err as Error).message}`);
  }
}

function validate(): void {
  const issues = validateBaseLevels([level], kit).filter((i) => !i.message.includes('needs optimalMoves'));
  say(issues.length ? issues.map((i) => `✖ ${i.message}`).join('\n') : '✔ Schema valid.');
}

function solve(): void {
  try {
    const t0 = performance.now();
    const res = solveLevel(kit.logic, level, undefined, { maxNodes: 400_000, maxDepth: 300 });
    const ms = Math.round(performance.now() - t0);
    if (res.status === 'solved') {
      const code = encodeSolution(res.path, kit.logic.encodeAction);
      const replay = replaySolution(kit.logic, level, code);
      level.optimalMoves = res.path.length;
      level.solution = code;
      delete level.targetMoves;
      refresh();
      say(`✔ Solved in ${res.path.length} moves (proven optimal) · ${res.stats.expanded} states · ${ms}ms\n${code}\n${res.path.map((a) => kit.actionLabels[kit.logic.encodeAction(a)] ?? kit.logic.encodeAction(a)).join(' → ')}\nreplay: ${replay.ok ? 'ok' : replay.error}`);
    } else if (res.status === 'unsolvable') {
      say(`✖ Proven unsolvable (${res.stats.expanded} states explored, ${ms}ms).`);
    } else {
      say(`~ Search budget exceeded after ${res.stats.expanded} states (${ms}ms). Not a proof of unsolvability.`);
    }
  } catch (err) {
    say(`Solver error: ${(err as Error).message}`);
  }
}

let game: PuzzleGame | null = null;
const playtestEl = document.getElementById('playtest')!;
const playtestHost = document.getElementById('playtest-host')!;
document.getElementById('playtest-close')!.addEventListener('click', () => {
  game?.dispose();
  game = null;
  playtestHost.innerHTML = '';
  playtestEl.classList.add('is-hidden');
});

async function playtest(): Promise<void> {
  const loader = GAME_LOADERS[kit.id];
  if (!loader) return say('No playable game module for this toolkit.');
  const { definition } = await loader();
  // Inject the draft as the only level so the shell starts on it directly.
  const draft = JSON.parse(JSON.stringify(level)) as Level;
  if (draft.optimalMoves === undefined && draft.targetMoves === undefined) draft.targetMoves = 99;
  (definition.levels as unknown as Level[]).length = 0;
  (definition.levels as unknown as Level[]).push(draft);
  const storage = new StorageManager();
  const settings = new SettingsStore(storage, 'editor');
  const audio = new AudioManager(settings);
  playtestEl.classList.remove('is-hidden');
  game = definition.create();
  await game.initialize({ container: playtestHost, audio, settings, storage, platform: editorPlatform(), standalone: true });
  game.startLevel(draft.id);
}

render();

/** The playtest runs with no SDK and no ads. */
function editorPlatform(): PlatformManager {
  const config = readPlatformConfig({ VITE_PLATFORM: 'web', VITE_ENABLE_ADS: 'false' });
  return new PlatformManager(new WebAdapter(config), config);
}
