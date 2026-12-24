/**
 * npm run generate:pack [-- --seed 2026] [--easy 60] [--medium 70] [--hard 70] [--dry]
 *
 * Builds the Shadow Bridge level pack. The hand-made levels (sb-001 .. sb-016)
 * are kept as they are; every other level is searched for with simulated
 * annealing over small boards, scored by how much planning the level needs:
 *
 *   - optimal solution length
 *   - the minimum number of sun turns any optimal solution needs
 *   - pillars whose shadow is used under several sun directions (few pillars, many uses)
 *   - long shadows actually walked on
 *   - reachable states off the solution (places to go wrong)
 *
 * Boards are then cleaned (unreachable cells and useless pillars removed, pillar
 * heights trimmed to the shadow that matters), de-duplicated under rotation and
 * mirroring, solved again with the real game rules and written to levels.json.
 * Deterministic for a given seed. Development-only; never bundled.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { replaySolution, solveLevel } from '../../src/core/game/GameLogic';
import { createRng } from '../../src/core/utils/MathUtils';
import { shadowBridgeLogic } from '../../src/game/logic/ShadowBridgeLogic';
import type { SbLevel } from '../../src/game/logic/types';

type Tier = 'easy' | 'medium' | 'hard';

const args = process.argv.slice(2);
const flag = (name: string, def: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const SEED = Number(flag('seed', '2026'));
const TARGET: Record<Tier, number> = { easy: Number(flag('easy', '60')), medium: Number(flag('medium', '70')), hard: Number(flag('hard', '70')) };
const DRY = args.includes('--dry');
const LEVELS_PATH = resolve('src/game/levels/levels.json');
const HANDMADE = 16;
/** Tier of each hand-made level, by position in the teaching order. */
const HANDMADE_TIER = (n: number, original: string): string => (n <= 2 ? original : n <= 10 ? 'easy' : n <= 13 ? 'medium' : 'hard');

// ---------------------------------------------------------------- board model

// Cell codes: 0 outside, 1 floor, 2 void, 3 wall, 4 start, 5 goal, 10 + h pillar of height h.
const X = 0, F = 1, V = 2, W = 3, S = 4, G = 5, P = 10;
const SUNS = ['north', 'east', 'south', 'west'] as const;
/** Shadow direction (away from the sun) per sun index. */
const SHADOW = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const MOVES: Array<[number, number, string]> = [[0, -1, 'U'], [1, 0, 'R'], [0, 1, 'D'], [-1, 0, 'L']];

interface Board {
  w: number;
  h: number;
  cells: number[];
  sun: number;
}

interface Evaluation {
  solved: boolean;
  /** Optimal move count. */
  length: number;
  /** Fewest sun turns among all optimal solutions. */
  turns: number;
  path: string;
  reachableStates: number;
  reachableCells: Uint8Array;
  /** Closest any reachable cell gets to the goal (search gradient when unsolved). */
  closest: number;
  shadowSteps: number;
  reuse: number;
  reach: number;
  pillars: number;
  floors: number;
  walls: number;
  maxHeight: number;
}

function shadowMasks(b: Board): Uint8Array[] {
  const masks = SUNS.map(() => new Uint8Array(b.w * b.h));
  for (let i = 0; i < b.cells.length; i++) {
    const c = b.cells[i];
    if (c < P) continue;
    const px = i % b.w, pz = (i / b.w) | 0;
    for (let s = 0; s < 4; s++) {
      for (let k = 1; k <= c - P; k++) {
        const x = px + SHADOW[s][0] * k, z = pz + SHADOW[s][1] * k;
        if (x < 0 || z < 0 || x >= b.w || z >= b.h) break;
        masks[s][z * b.w + x] = 1;
      }
    }
  }
  return masks;
}

function evaluate(b: Board): Evaluation {
  const n = b.w * b.h;
  const masks = shadowMasks(b);
  const solid = (i: number, s: number): boolean => {
    const c = b.cells[i];
    return c === F || c === S || c === G || (c === V && masks[s][i] === 1);
  };
  const start = b.cells.indexOf(S), goal = b.cells.indexOf(G);
  const dist = new Int16Array(n * 4).fill(-1);
  const rot = new Int16Array(n * 4);
  const prev = new Int32Array(n * 4).fill(-1);
  const act = new Array<string>(n * 4).fill('');
  const queue: number[] = [start * 4 + b.sun];
  dist[queue[0]] = 0;
  const reachableCells = new Uint8Array(n);
  const gx = goal % b.w, gz = (goal / b.w) | 0;
  let closest = Infinity;
  const visit = (from: number, to: number, isTurn: number, code: string): void => {
    if (dist[to] === -1) {
      dist[to] = dist[from] + 1;
      rot[to] = rot[from] + isTurn;
      prev[to] = from;
      act[to] = code;
      queue.push(to);
    } else if (dist[to] === dist[from] + 1 && rot[from] + isTurn < rot[to]) {
      rot[to] = rot[from] + isTurn;
      prev[to] = from;
      act[to] = code;
    }
  };
  for (let q = 0; q < queue.length; q++) {
    const state = queue[q];
    const i = state >> 2, s = state & 3;
    reachableCells[i] = 1;
    const x = i % b.w, z = (i / b.w) | 0;
    closest = Math.min(closest, Math.abs(x - gx) + Math.abs(z - gz));
    if (i === goal) continue;
    for (const [dx, dz, code] of MOVES) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= b.w || nz >= b.h) continue;
      const j = nz * b.w + nx;
      if (solid(j, s)) visit(state, j * 4 + s, 0, code);
    }
    const cw = (s + 1) & 3, ccw = (s + 3) & 3;
    if (solid(i, cw)) visit(state, i * 4 + cw, 1, 'E');
    if (solid(i, ccw)) visit(state, i * 4 + ccw, 1, 'Q');
  }
  let pillars = 0, floors = 0, walls = 0, maxHeight = 0;
  for (const c of b.cells) {
    if (c >= P) {
      pillars++;
      maxHeight = Math.max(maxHeight, c - P);
    } else if (c === F) floors++;
    else if (c === W) walls++;
  }
  const out: Evaluation = {
    solved: false, length: 0, turns: 0, path: '', reachableStates: queue.length, reachableCells, closest,
    shadowSteps: 0, reuse: 0, reach: 0, pillars, floors, walls, maxHeight,
  };
  let end = -1;
  for (let s = 0; s < 4; s++) {
    const st = goal * 4 + s;
    if (dist[st] === -1) continue;
    if (end === -1 || dist[st] < dist[end] || (dist[st] === dist[end] && rot[st] < rot[end])) end = st;
  }
  if (end === -1) return out;
  out.solved = true;
  out.length = dist[end];
  out.turns = rot[end];
  // Walk the solution back and record which pillars carry it, under which suns.
  const usedSuns = new Map<number, Set<number>>();
  const farthest = new Map<number, number>();
  const codes: string[] = [];
  for (let st = end; st !== -1; st = prev[st]) {
    if (prev[st] !== -1) codes.push(act[st]);
    const i = st >> 2, s = st & 3;
    if (b.cells[i] !== V) continue;
    if (act[st] !== 'E' && act[st] !== 'Q') out.shadowSteps++;
    const x = i % b.w, z = (i / b.w) | 0;
    for (let k = 1; k <= 9; k++) {
      const px = x - SHADOW[s][0] * k, pz = z - SHADOW[s][1] * k;
      if (px < 0 || pz < 0 || px >= b.w || pz >= b.h) break;
      const p = pz * b.w + px;
      if (b.cells[p] >= P + k) {
        if (!usedSuns.has(p)) usedSuns.set(p, new Set());
        usedSuns.get(p)!.add(s);
        farthest.set(p, Math.max(farthest.get(p) ?? 0, k));
      }
    }
  }
  out.path = codes.reverse().join('');
  for (const set of usedSuns.values()) if (set.size >= 2) out.reuse++;
  for (const k of farthest.values()) out.reach += k;
  return out;
}

// ---------------------------------------------------------------- tiers

interface TierSpec {
  size: [number, number];
  length: [number, number];
  turns: [number, number];
  pillars: [number, number];
  maxHeight: number;
  wallWeight: number;
  iterations: number;
}

const TIERS: Record<Tier, TierSpec> = {
  easy: { size: [4, 6], length: [6, 11], turns: [1, 2], pillars: [2, 3], maxHeight: 3, wallWeight: 0, iterations: 2500 },
  medium: { size: [5, 7], length: [11, 18], turns: [3, 5], pillars: [2, 4], maxHeight: 5, wallWeight: 0.25, iterations: 6000 },
  hard: { size: [6, 8], length: [18, 32], turns: [5, 99], pillars: [2, 5], maxHeight: 6, wallWeight: 0.3, iterations: 14000 },
};

interface Goal {
  tier: Tier;
  spec: TierSpec;
  targetLength: number;
  pillarCap: number;
}

function score(e: Evaluation, g: Goal): number {
  if (!e.solved) return -1000 + e.reachableStates * 0.2 - e.closest * 3;
  const { spec } = g;
  let s = -Math.abs(e.length - g.targetLength) * 3;
  s += Math.min(e.turns, spec.turns[1]) * 5 - Math.max(0, e.turns - spec.turns[1]) * 8;
  s += e.reuse * 4 + e.reach * 0.8 + e.shadowSteps * 0.4;
  s += Math.min(e.reachableStates - e.length - 1, 14) * 0.3;
  s -= e.pillars * 2 + Math.max(0, e.pillars - g.pillarCap) * 40;
  s -= e.floors * 0.9 + e.walls * 1.5;
  return s;
}

function accepts(e: Evaluation, g: Goal, b: Board): boolean {
  const { spec } = g;
  return (
    e.solved &&
    // Two turns before the first step are padding, not a puzzle.
    !/^(QQ|EE)/.test(e.path) &&
    e.length >= spec.length[0] && e.length <= spec.length[1] &&
    e.turns >= spec.turns[0] && e.turns <= spec.turns[1] &&
    e.pillars >= 1 && e.pillars <= g.pillarCap &&
    e.maxHeight <= spec.maxHeight &&
    e.shadowSteps >= Math.ceil(e.length * 0.3) &&
    b.w <= spec.size[1] && b.h <= spec.size[1] && b.w * b.h >= 6
  );
}

// ---------------------------------------------------------------- search

const rng = createRng(SEED);
const randInt = (lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));

function randomToken(spec: TierSpec): number {
  const r = rng() * (3 + 2 + 4 + 1.6 + spec.wallWeight);
  if (r < 3) return X;
  if (r < 5) return F;
  if (r < 9) return V;
  if (r < 10.6) return P + randInt(1, spec.maxHeight);
  return W;
}

function mutate(b: Board, spec: TierSpec): Board {
  const cells = b.cells.slice();
  let sun = b.sun;
  const n = cells.length;
  const r = rng();
  if (r < 0.6) {
    let i = randInt(0, n - 1);
    while (cells[i] === S || cells[i] === G) i = randInt(0, n - 1);
    cells[i] = randomToken(spec);
  } else if (r < 0.72) {
    const which = rng() < 0.5 ? S : G;
    const from = cells.indexOf(which);
    let to = randInt(0, n - 1);
    while (cells[to] === S || cells[to] === G) to = randInt(0, n - 1);
    cells[from] = cells[to] >= P || cells[to] === W ? F : cells[to];
    cells[to] = which;
  } else if (r < 0.8) {
    sun = randInt(0, 3);
  } else {
    const ps: number[] = [];
    cells.forEach((c, i) => c >= P && ps.push(i));
    if (ps.length === 0) return mutate(b, spec);
    const i = ps[randInt(0, ps.length - 1)];
    if (rng() < 0.5) {
      cells[i] = P + Math.max(1, Math.min(spec.maxHeight, cells[i] - P + (rng() < 0.5 ? -1 : 1)));
    } else {
      const [dx, dz] = MOVES[randInt(0, 3)];
      const x = (i % b.w) + dx, z = ((i / b.w) | 0) + dz;
      if (x >= 0 && z >= 0 && x < b.w && z < b.h) {
        const j = z * b.w + x;
        if (cells[j] !== S && cells[j] !== G) [cells[i], cells[j]] = [cells[j], cells[i]];
      }
    }
  }
  return { w: b.w, h: b.h, cells, sun };
}

/** Removes everything that plays no part, trims pillar heights and crops the board. */
function clean(b: Board): Board {
  const cells = b.cells.slice();
  const board = (): Board => ({ w: b.w, h: b.h, cells, sun: b.sun });
  const neighbours = (i: number): number[] => {
    const x = i % b.w, z = (i / b.w) | 0;
    const out: number[] = [];
    for (const [dx, dz] of MOVES) {
      const nx = x + dx, nz = z + dz;
      if (nx >= 0 && nz >= 0 && nx < b.w && nz < b.h) out.push(nz * b.w + nx);
    }
    return out;
  };
  const reach = evaluate(board()).reachableCells;
  // Pillars: keep only those that shadow a walkable void, as tall as that shadow needs.
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] < P) continue;
    const px = i % b.w, pz = (i / b.w) | 0;
    let need = 0;
    for (let s = 0; s < 4; s++) {
      for (let k = 1; k <= cells[i] - P; k++) {
        const x = px + SHADOW[s][0] * k, z = pz + SHADOW[s][1] * k;
        if (x < 0 || z < 0 || x >= b.w || z >= b.h) break;
        const j = z * b.w + x;
        if (cells[j] === V && reach[j]) need = Math.max(need, k);
      }
    }
    cells[i] = need === 0 ? X : P + need;
  }
  const masks = shadowMasks(board());
  for (let i = 0; i < cells.length; i++) {
    if (reach[i]) continue;
    const nearPath = neighbours(i).some((j) => reach[j]);
    if (cells[i] === F) cells[i] = X;
    else if (cells[i] === W && !nearPath) cells[i] = X;
    // An unreachable void survives only as a decoy: a shadow can fall on it, next to the route.
    else if (cells[i] === V && !(nearPath && masks.some((m) => m[i] === 1))) cells[i] = X;
  }
  // Crop empty borders.
  let x0 = b.w, x1 = -1, z0 = b.h, z1 = -1;
  cells.forEach((c, i) => {
    if (c === X) return;
    const x = i % b.w, z = (i / b.w) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  });
  const w = x1 - x0 + 1, h = z1 - z0 + 1;
  const cropped: number[] = [];
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cropped.push(cells[z * b.w + x]);
  return { w, h, cells: cropped, sun: b.sun };
}

function search(g: Goal): Board | null {
  const { spec } = g;
  const w = randInt(spec.size[0], spec.size[1]), h = randInt(spec.size[0], spec.size[1]);
  const cells = Array.from({ length: w * h }, () => (rng() < 0.5 ? X : randomToken(spec)));
  const s = randInt(0, w * h - 1);
  let goal = randInt(0, w * h - 1);
  while (goal === s) goal = randInt(0, w * h - 1);
  cells[s] = S;
  cells[goal] = G;
  let cur: Board = { w, h, cells, sun: randInt(0, 3) };
  let curScore = score(evaluate(cur), g);
  let best = cur, bestScore = curScore;
  for (let it = 0; it < spec.iterations; it++) {
    const t = 2.5 * (1 - it / spec.iterations) + 0.05;
    const next = mutate(cur, spec);
    const sc = score(evaluate(next), g);
    if (sc >= curScore || rng() < Math.exp((sc - curScore) / t)) {
      cur = next;
      curScore = sc;
      if (sc > bestScore) {
        best = next;
        bestScore = sc;
      }
    }
  }
  const cleaned = clean(best);
  return accepts(evaluate(cleaned), g, cleaned) ? cleaned : null;
}

// ---------------------------------------------------------------- output

function toGrid(b: Board): string[][] {
  const token = (c: number): string => (c >= P ? `P${c - P}` : 'XFVWSG'[c]);
  return Array.from({ length: b.h }, (_, z) => Array.from({ length: b.w }, (_, x) => token(b.cells[z * b.w + x])));
}

/** Layout key that is identical for all eight rotations and mirror images of a board. */
function canonical(grid: string[][]): string {
  const variants: string[] = [];
  let g = grid;
  for (let r = 0; r < 4; r++) {
    g = g[0].map((_, x) => g.map((row) => row[x]).reverse());
    variants.push(g.map((row) => row.join(' ')).join('/'));
    variants.push(g.map((row) => [...row].reverse().join(' ')).join('/'));
  }
  return variants.sort()[0];
}

const ADJECTIVES = [
  'Amber', 'Silent', 'Golden', 'Broken', 'Hidden', 'Hollow', 'Crooked', 'Sunken', 'Gilded', 'Fading', 'Burning', 'Quiet', 'Narrow', 'Distant', 'Ancient',
  'Leaning', 'Twin', 'Lonely', 'Restless', 'Patient', 'Scarlet', 'Ivory', 'Dusty', 'Waning', 'Rising', 'Sleeping', 'Shifting', 'Forgotten', 'Buried', 'Marble',
  'Copper', 'Ashen', 'Velvet', 'Wandering', 'Stolen', 'Borrowed', 'Winding', 'Tilted', 'Pale', 'Last', 'Seventh', 'Secret', 'Weathered', 'Slanting', 'Humble',
];
const NOUNS = [
  'Obelisk', 'Colonnade', 'Gate', 'Terrace', 'Dial', 'Meridian', 'Causeway', 'Courtyard', 'Threshold', 'Passage', 'Spire', 'Arcade', 'Cloister', 'Plinth', 'Dusk',
  'Noon', 'Dawn', 'Equinox', 'Gnomon', 'Horizon', 'Monolith', 'Procession', 'Ruin', 'Sanctum', 'Stair', 'Vigil', 'Watchtower', 'Zenith', 'Crossing', 'Detour',
  'Footpath', 'Garden', 'Halo', 'Ledge', 'Mirage', 'Oasis', 'Pilgrim', 'Quarry', 'Relic', 'Shrine', 'Temple', 'Umbra', 'Vault', 'Well', 'Ziggurat',
];

const existing = JSON.parse(readFileSync(LEVELS_PATH, 'utf8')) as SbLevel[];
const handmade = existing.filter((l) => Number(l.id.slice(3)) <= HANDMADE);
if (handmade.length !== HANDMADE) throw new Error(`expected ${HANDMADE} hand-made levels, found ${handmade.length}`);
handmade.forEach((l, i) => (l.difficulty = HANDMADE_TIER(i + 1, l.difficulty) as SbLevel['difficulty']));

const seen = new Set(handmade.map((l) => canonical(l.grid)));
const usedNames = new Set(handmade.map((l) => l.name));
const nextName = (): string => {
  for (;;) {
    const name = `${ADJECTIVES[randInt(0, ADJECTIVES.length - 1)]} ${NOUNS[randInt(0, NOUNS.length - 1)]}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
};

interface Candidate {
  level: SbLevel;
  rank: number;
}

const generated: Record<Tier, Candidate[]> = { easy: [], medium: [], hard: [] };
for (const tier of ['easy', 'medium', 'hard'] as const) {
  const spec = TIERS[tier];
  const want = TARGET[tier] - handmade.filter((l) => l.difficulty === tier || (tier === 'easy' && l.difficulty === 'tutorial')).length;
  let attempts = 0;
  const started = Date.now();
  while (generated[tier].length < want && attempts < want * 60) {
    attempts++;
    const goal: Goal = { tier, spec, targetLength: randInt(spec.length[0] + 1, spec.length[1] - (tier === 'hard' ? 4 : 0)), pillarCap: randInt(spec.pillars[0], spec.pillars[1]) };
    const board = search(goal);
    if (!board) continue;
    const grid = toGrid(board);
    const key = canonical(grid);
    if (seen.has(key)) continue;
    const level: SbLevel = { id: 'sb-pending', name: 'pending', difficulty: tier, grid, sun: SUNS[board.sun] };
    // The real rules have the last word.
    const res = solveLevel(shadowBridgeLogic, level, undefined, { maxNodes: 200_000, maxDepth: 200 });
    const e = evaluate(board);
    if (res.status !== 'solved' || res.path.length !== e.length) throw new Error(`generator and game rules disagree on\n${grid.map((r) => r.join(' ')).join('\n')}`);
    // Store the generator's own optimal route: it is the one with the fewest sun turns.
    const solution = e.path;
    const replay = replaySolution(shadowBridgeLogic, level, solution);
    if (!replay.ok || replay.moves !== res.path.length) throw new Error('generated solution does not replay');
    seen.add(key);
    level.optimalMoves = res.path.length;
    level.solution = solution;
    generated[tier].push({ level, rank: e.length + e.turns * 3 + Math.min(e.reachableStates - e.length, 20) * 0.15 - e.floors * 0.3 });
  }
  generated[tier].sort((a, b) => a.rank - b.rank);
  console.log(`${tier.padEnd(6)} ${generated[tier].length}/${want} generated in ${attempts} searches (${((Date.now() - started) / 1000).toFixed(1)}s)`);
}

const pack: SbLevel[] = [];
let nextId = HANDMADE + 1;
for (const tier of ['easy', 'medium', 'hard'] as const) {
  pack.push(...handmade.filter((l) => l.difficulty === tier || (tier === 'easy' && l.difficulty === 'tutorial')));
  for (const c of generated[tier]) {
    c.level.id = `sb-${String(nextId++).padStart(3, '0')}`;
    c.level.name = nextName();
    pack.push(c.level);
  }
}

for (const tier of ['easy', 'medium', 'hard'] as const) {
  const ls = generated[tier].map((c) => c.level);
  if (ls.length === 0) continue;
  const turns = ls.map((l) => (l.solution!.match(/[QE]/g) ?? []).length);
  const moves = ls.map((l) => l.optimalMoves!);
  const pillars = ls.map((l) => l.grid.flat().filter((t) => t.startsWith('P')).length);
  const avg = (a: number[]): string => (a.reduce((n, v) => n + v, 0) / a.length).toFixed(1);
  console.log(`  ${tier.padEnd(6)} moves ${Math.min(...moves)}-${Math.max(...moves)} (avg ${avg(moves)})  turns avg ${avg(turns)}  pillars avg ${avg(pillars)}`);
}
if (DRY) console.log(`dry run: ${pack.length} levels not written`);
else {
  writeFileSync(LEVELS_PATH, JSON.stringify(pack, null, 2) + '\n');
  console.log(`wrote ${pack.length} levels to ${LEVELS_PATH}`);
}
