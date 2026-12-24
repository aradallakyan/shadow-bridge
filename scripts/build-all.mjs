#!/usr/bin/env node
/**
 * Builds every production target (or the ones named). A failing or
 * unconfigured target is reported and the others still build.
 *
 *   node scripts/build-all.mjs [targets...] [--game shadow-bridge] [--zip]
 * With --zip, every target that passed validation and has complete configuration
 * is packaged into releases/ (targets with CONFIG_REQUIRED or FAILED are not).
 */
import { buildTarget } from './lib/build.mjs';
import { parseArgs, resolveGame, resolveTargets } from './lib/project.mjs';
import { generateReport } from './lib/report.mjs';
import { packageTarget } from './lib/package.mjs';

const args = parseArgs();
try {
  const game = resolveGame(args);
  const targets = resolveTargets(args);
  const summary = [];
  for (const t of targets) {
    let rec = buildTarget(t);
    if (args.zip && !(rec.statuses ?? []).includes('FAILED')) rec = packageTarget(game, t);
    summary.push([t.id, (rec.statuses ?? []).join(', ')]);
  }
  generateReport();
  console.log('\nSummary');
  for (const [id, s] of summary) console.log(`  ${id.padEnd(18)} ${s}`);
  console.log('\nReport: reports/build-report.md');
  process.exit(summary.some(([, s]) => s.includes('FAILED')) ? 1 : 0);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
