#!/usr/bin/env node
/**
 * Validates built targets in dist/ and prints the SDK isolation matrix.
 *
 *   node scripts/validate-build.mjs [targets...|all] [--game shadow-bridge]
 *
 * Exit code 1 if any validated target FAILED. Targets that were never built are
 * listed as NOT_BUILT and do not fail the run unless named explicitly.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SDK_MARKERS } from './platforms.mjs';
import { validateAndRecord } from './lib/build.mjs';
import { distDir, parseArgs, resolveGame, resolveTargets } from './lib/project.mjs';
import { generateReport } from './lib/report.mjs';

const args = parseArgs();
try {
  resolveGame(args);
  const named = args._.length > 0 && !args._.includes('all');
  const targets = resolveTargets(args);
  const rows = [];
  let failed = 0;
  for (const t of targets) {
    if (!named && !existsSync(join(distDir(t), 'index.html'))) {
      rows.push({ id: t.id, statuses: ['NOT_BUILT'], isolation: null });
      continue;
    }
    console.log(`\n=== ${t.label} (dist/${t.id})`);
    const rec = validateAndRecord(t);
    if (rec.statuses.includes('FAILED')) failed++;
    rows.push({ id: t.id, statuses: rec.statuses, isolation: rec.sdk?.isolation ?? null });
  }

  const cols = Object.keys(SDK_MARKERS);
  console.log('\nSDK isolation matrix (x = platform code present in the build)\n');
  console.log(`${'target'.padEnd(18)}${cols.map((c) => c.padEnd(18)).join('')}status`);
  for (const r of rows) {
    const cells = cols.map((c) => (r.isolation ? (r.isolation[c] ? 'x' : '.') : '-').padEnd(18)).join('');
    console.log(`${r.id.padEnd(18)}${cells}${r.statuses.join(', ')}`);
  }
  generateReport();
  console.log('\nReport: reports/build-report.md');
  process.exit(failed ? 1 : 0);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
