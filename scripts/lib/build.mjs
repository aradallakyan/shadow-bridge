import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { configProblems } from '../platforms.mjs';
import { ROOT, targetEnv } from './project.mjs';
import { updateTargetRecord } from './report.mjs';
import { validateTarget } from './validate.mjs';

/** Vite is started with the current Node binary: no shell, no npx, identical on every OS. */
export const VITE = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

export function viteEnv(target) {
  return { ...process.env, ...target.env, VITE_PLATFORM: target.platform, SB_BUILD_TARGET: target.id };
}

export function printValidation(v) {
  for (const e of v.errors) console.error(`  ERROR ${e}`);
  for (const w of v.warnings) console.warn(`  warn  ${w}`);
  console.log(`  ${v.statuses.join(', ')} - ${v.files.length} files, ${(v.totalBytes / 1024).toFixed(1)} KB in ${v.dist}`);
}

/** Validates a built target and stores the result (without the file list) in its report record. */
export function validateAndRecord(target, extra = {}) {
  const v = validateTarget(target);
  printValidation(v);
  const { files, ...rest } = v;
  return updateTargetRecord(target.id, { ...rest, fileCount: files.length, ...extra });
}

/** Builds one target into dist/<target>/ (only that folder is replaced) and validates it. */
export function buildTarget(target, { validate = true } = {}) {
  console.log(`\n=== ${target.label} -> dist/${target.id}/`);
  for (const p of configProblems(target.platform, targetEnv(target))) console.warn(`  CONFIG_REQUIRED: ${p}`);
  const started = Date.now();
  const r = spawnSync(process.execPath, [VITE, 'build', '--mode', target.platform], { cwd: ROOT, env: viteEnv(target), stdio: 'inherit' });
  const build = { ok: r.status === 0, ms: Date.now() - started, at: new Date().toISOString() };
  const base = { target: target.id, platform: target.platform, label: target.label, build, zip: null };
  if (!build.ok) {
    console.error(`  build FAILED for ${target.id}`);
    return updateTargetRecord(target.id, { ...base, statuses: ['FAILED'], errors: ['vite build failed'] });
  }
  if (!validate) return updateTargetRecord(target.id, base);
  return validateAndRecord(target, base);
}

/** Runs the Vite dev server for one target (blocks until it exits). */
export function serveTarget(target) {
  console.log(`Dev server for ${target.label} (mode ${target.platform}). Development build, not a release.`);
  const r = spawnSync(process.execPath, [VITE, '--mode', target.platform], { cwd: ROOT, env: viteEnv(target), stdio: 'inherit' });
  return r.status ?? 0;
}
