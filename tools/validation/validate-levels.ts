/**
 * npm run validate:levels [-- --game <id>] [--write] [--budget N]
 *
 * For every shipped level:
 *  1. validates the schema (ids, tokens, start/goal)
 *  2. replays the stored solution with the real rules and checks victory
 *  3. runs the solver; when it proves an optimum it must match optimalMoves
 *  4. with --write, fills/updates `solution` and `optimalMoves` in the JSON files
 *
 * Exit code 1 when any level fails. A solver budget overrun is reported as
 * "unverified", never as unsolvable.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeSolution, replaySolution, solveLevel } from '../../src/core/game/GameLogic';
import { validateBaseLevels, type BaseLevelDefinition } from '../../src/core/puzzle/LevelValidator';
import { loadToolkits } from './registry';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? 'true') : undefined;
};
const gameFilter = flag('game');
const write = args.includes('--write');
const budget = Number(flag('budget') ?? 600_000);

const toolkits = await loadToolkits(gameFilter);
if (toolkits.length === 0) {
  console.error('No game toolkits found.');
  process.exit(1);
}

let failures = 0;
let total = 0;
for (const kit of toolkits) {
  console.log(`\n\x1b[1m${kit.title}\x1b[0m (${kit.levels.length} levels)`);
  const issues = validateBaseLevels(kit.levels, kit);
  // Allow missing optimalMoves/targetMoves when --write will fill them.
  const schemaIssues = issues.filter((i) => !(write && i.message.includes('needs optimalMoves')));
  for (const i of schemaIssues) {
    failures++;
    console.log(`  ✖ ${i.levelId}: ${i.message}`);
  }
  const filePath = resolve(kit.levelsPath);
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as BaseLevelDefinition[];
  let changed = false;

  for (const level of kit.levels) {
    total++;
    const tag = `${level.id.padEnd(8)} ${level.name.padEnd(22)}`;
    const res = solveLevel(kit.logic, level, undefined, { maxNodes: budget, maxDepth: 400 });
    const rawLevel = raw.find((l) => l.id === level.id)!;

    if (res.status === 'unsolvable') {
      failures++;
      console.log(`  ✖ ${tag} UNSOLVABLE (${res.stats.expanded} states explored)`);
      continue;
    }
    if (res.status === 'budget') {
      // Cannot prove optimum; stored solution must still replay.
      if (level.solution) {
        const r = replaySolution(kit.logic, level, level.solution);
        if (!r.ok) {
          failures++;
          console.log(`  ✖ ${tag} budget exceeded and stored solution fails: ${r.error}`);
        } else {
          console.log(`  ~ ${tag} unverified optimum (budget ${budget} exceeded); solution replays in ${r.moves} moves`);
          if (write && rawLevel.targetMoves === undefined && rawLevel.optimalMoves === undefined) {
            rawLevel.targetMoves = r.moves;
            changed = true;
          }
        }
      } else {
        failures++;
        console.log(`  ✖ ${tag} budget exceeded and no stored solution`);
      }
      continue;
    }

    const optimal = res.path.length;
    const encoded = encodeSolution(res.path, kit.logic.encodeAction);
    const replay = replaySolution(kit.logic, level, encoded);
    if (!replay.ok) {
      failures++;
      console.log(`  ✖ ${tag} solver path does not replay: ${replay.error}`);
      continue;
    }
    let ok = true;
    const notes: string[] = [];
    if (level.solution) {
      const r = replaySolution(kit.logic, level, level.solution);
      if (!r.ok) {
        ok = false;
        notes.push(`stored solution fails (${r.error})`);
      } else if (r.moves !== optimal) notes.push(`stored solution has ${r.moves} moves, optimum ${optimal}`);
    } else notes.push('no stored solution');
    if (level.optimalMoves !== undefined && level.optimalMoves !== optimal) {
      ok = false;
      notes.push(`optimalMoves=${level.optimalMoves} but solver found ${optimal}`);
    }
    if (level.optimalMoves === undefined) notes.push('optimalMoves missing');

    if (write && (rawLevel.optimalMoves !== optimal || !rawLevel.solution || replaySolution(kit.logic, level, rawLevel.solution).moves !== optimal)) {
      rawLevel.optimalMoves = optimal;
      rawLevel.solution = encoded;
      delete rawLevel.targetMoves;
      changed = true;
      notes.push('→ written');
      ok = true;
    }
    if (!ok) failures++;
    console.log(`  ${ok ? '✔' : '✖'} ${tag} optimal ${String(optimal).padStart(3)}  ${res.stats.expanded.toString().padStart(7)} states ${String(res.stats.durationMs).padStart(7)}ms  ${notes.join('; ')}`);
  }
  if (write && changed) {
    writeFileSync(filePath, JSON.stringify(raw, null, 2) + '\n');
    console.log(`  saved ${kit.levelsPath}`);
  }
}

console.log(`\n${total - failures}/${total} levels verified${failures ? `, ${failures} problem(s)` : ''}.`);
process.exit(failures ? 1 : 0);
