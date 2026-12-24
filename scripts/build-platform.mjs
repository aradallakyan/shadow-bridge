#!/usr/bin/env node
/**
 * Builds (or serves with --dev) platform targets.
 *
 *   node scripts/build-platform.mjs <target...> [--game shadow-bridge] [--dev] [--no-validate]
 *   targets: crazygames (Basic Launch, default) | crazygames-full | gamepix | poki | gamedistribution | itch | web | all
 *
 * Each target goes to dist/<target>/ and only that folder is replaced, so
 * building one platform never deletes another.
 */
import { buildTarget, serveTarget } from './lib/build.mjs';
import { parseArgs, resolveGame, resolveTargets } from './lib/project.mjs';
import { generateReport } from './lib/report.mjs';

const args = parseArgs();
try {
  resolveGame(args);
  const targets = resolveTargets(args, { allowAll: false });
  if (args.dev) {
    if (targets.length !== 1) throw new Error('--dev takes exactly one target');
    process.exit(serveTarget(targets[0]));
  }
  let failed = 0;
  for (const t of targets) if ((buildTarget(t, { validate: !args['no-validate'] }).statuses ?? []).includes('FAILED')) failed++;
  generateReport();
  console.log('\nReport: reports/build-report.md');
  process.exit(failed ? 1 : 0);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
