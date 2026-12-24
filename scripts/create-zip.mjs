#!/usr/bin/env node
/**
 * Packages already-built targets into releases/<game>-<target>-v<version>.zip.
 *
 *   node scripts/create-zip.mjs <target...|all> [--game shadow-bridge]
 *
 * The build is validated again first; targets that fail validation or still need
 * configuration (CONFIG_REQUIRED) are not packaged. Nothing is uploaded anywhere.
 */
import { packageTarget } from './lib/package.mjs';
import { parseArgs, resolveGame, resolveTargets } from './lib/project.mjs';
import { generateReport } from './lib/report.mjs';

const args = parseArgs();
try {
  const game = resolveGame(args);
  const targets = resolveTargets(args, { allowAll: false });
  let failed = 0;
  for (const t of targets) {
    console.log(`\n=== ZIP ${t.label}`);
    const rec = packageTarget(game, t);
    if (!rec.zip) failed++;
  }
  generateReport();
  process.exit(failed ? 1 : 0);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
