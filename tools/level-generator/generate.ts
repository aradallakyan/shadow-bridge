/**
 * npm run generate:levels -- --game <id> [--count 10] [--seed 42] [--width 6] [--height 6]
 *                            [--difficulty easy|medium|hard] [--out path.json] [--budget 200000]
 *
 * Seeded procedural level generator. Boards are filled from the game's
 * `GeneratorProfile`, solved with the real rules, scored and de-duplicated.
 * Output is a JSON array compatible with the game's level schema (including a
 * verified `solution` and `optimalMoves`). Development-only; never bundled.
 */
import { writeFileSync } from 'node:fs';
import { encodeSolution, replaySolution, solveLevel } from '../../src/core/game/GameLogic';
import type { GameToolkit } from '../../src/core/game/GameToolkit';
import type { BaseLevelDefinition } from '../../src/core/puzzle/LevelValidator';
import { createRng, hashString } from '../../src/core/utils/MathUtils';
import { loadToolkits } from '../validation/registry';

const args = process.argv.slice(2);
const flag = (name: string, def: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const gameId = flag('game', 'shadow-bridge');
const count = Number(flag('count', '10'));
const seed = Number(flag('seed', String(Date.now() % 100000)));
const width = Number(flag('width', '6'));
const height = Number(flag('height', '5'));
const difficulty = flag('difficulty', 'medium') as 'easy' | 'medium' | 'hard';
const budget = Number(flag('budget', '200000'));
const out = flag('out', `generated/${gameId}-${difficulty}-${seed}.json`);

if (!gameId) {
  console.error('Usage: npm run generate:levels -- --game <id> [--count N] [--seed N] [--width W] [--height H] [--difficulty easy|medium|hard]');
  process.exit(1);
}
const [kit] = await loadToolkits(gameId);
if (!kit) {
  console.error(`Unknown game "${gameId}"`);
  process.exit(1);
}
if (!kit.generator) {
  console.error(`${kit.title} has no generator profile yet.`);
  process.exit(1);
}

const result = generateLevels(kit, { count, seed, width, height, difficulty, budget });
const dir = out.includes('/') ? out.slice(0, out.lastIndexOf('/')) : '.';
import('node:fs').then(({ mkdirSync }) => mkdirSync(dir, { recursive: true }));
writeFileSync(out, JSON.stringify(result.levels, null, 2) + '\n');
console.log(`${kit.title}: generated ${result.levels.length}/${count} levels in ${result.attempts} attempts (seed ${seed}) → ${out}`);
for (const l of result.levels) console.log(`  ${l.id.padEnd(10)} optimal ${String(l.optimalMoves).padStart(3)}  score ${(l as { score?: number }).score}`);

export interface GenerateOptions {
  count: number;
  seed: number;
  width: number;
  height: number;
  difficulty: 'easy' | 'medium' | 'hard';
  budget: number;
}

export function generateLevels(kit: GameToolkit, opts: GenerateOptions): { levels: BaseLevelDefinition[]; attempts: number } {
  const profile = kit.generator!;
  const rng = createRng(opts.seed);
  const levels: BaseLevelDefinition[] = [];
  const seen = new Set<string>();
  const totalWeight = profile.weights.reduce((n, w) => n + w.weight, 0);
  const pick = (): string => {
    let r = rng() * totalWeight;
    for (const w of profile.weights) {
      r -= w.weight;
      if (r <= 0) return w.token;
    }
    return profile.weights[profile.weights.length - 1].token;
  };
  let attempts = 0;
  const maxAttempts = opts.count * 400;
  while (levels.length < opts.count && attempts < maxAttempts) {
    attempts++;
    const grid: string[][] = Array.from({ length: opts.height }, () => Array.from({ length: opts.width }, pick));
    // Place singles on distinct random cells.
    const cells = new Set<string>();
    for (const token of profile.singles) {
      let x: number, z: number;
      do {
        x = Math.floor(rng() * opts.width);
        z = Math.floor(rng() * opts.height);
      } while (cells.has(`${x},${z}`));
      cells.add(`${x},${z}`);
      grid[z][x] = token;
    }
    const canonical = grid.map((r) => r.join(' ')).join('/');
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    const level: Record<string, unknown> = { id: `${kit.idPrefix}gen-${hashString(canonical).toString(36)}`, name: `Generated ${levels.length + 1}`, difficulty: opts.difficulty, grid };
    profile.decorate?.(level, rng);
    const typed = level as unknown as BaseLevelDefinition;
    let res;
    try {
      res = solveLevel(kit.logic, typed, undefined, { maxNodes: opts.budget, maxDepth: 200 });
    } catch {
      continue;
    }
    if (res.status !== 'solved') continue;
    if (res.path.length < profile.minMoves[opts.difficulty]) continue;
    const solution = encodeSolution(res.path, kit.logic.encodeAction);
    if (!replaySolution(kit.logic, typed, solution).ok) continue;
    typed.optimalMoves = res.path.length;
    typed.solution = solution;
    // Difficulty score: solution depth plus branching (states explored per move).
    (typed as { score?: number }).score = Math.round(res.path.length * 10 + Math.log2(1 + res.stats.expanded) * 5);
    levels.push(typed);
  }
  levels.sort((a, b) => ((a as { score?: number }).score ?? 0) - ((b as { score?: number }).score ?? 0));
  return { levels, attempts };
}
