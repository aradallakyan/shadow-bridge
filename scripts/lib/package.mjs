import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { distDir, packageInfo, RELEASES, zipName } from './project.mjs';
import { updateTargetRecord } from './report.mjs';
import { listFiles, releasable, validateTarget } from './validate.mjs';
import { createZip, readZip } from './zip.mjs';

/** Never packaged, even if something put them into dist/. */
const EXCLUDE = [/\.map$/i, /(^|\/)\.env/i, /(^|\/)\.DS_Store$/i, /(^|\/)__MACOSX(\/|$)/, /(^|\/)Thumbs\.db$/i, /\.tsx?$/i, /\.md$/i];

/**
 * Validates dist/<target>/ again, then writes releases/<game>-<target>-v<version>.zip
 * with index.html at the archive root, and re-reads the archive to verify it.
 * Targets that failed validation or still need configuration are not packaged.
 * @returns the updated report record
 */
export function packageTarget(game, target) {
  const { version } = packageInfo();
  const v = validateTarget(target);
  const rest = { ...v };
  delete rest.files;
  if (!releasable(v)) {
    const why = v.errors.length ? 'validation failed' : 'configuration required';
    console.error(`  ZIP skipped for ${target.id}: ${why}`);
    for (const p of v.configProblems) console.error(`    ${p}`);
    for (const e of v.errors) console.error(`    ${e}`);
    return updateTargetRecord(target.id, { ...rest, fileCount: v.files.length, zip: null });
  }

  const dir = distDir(target);
  const files = listFiles(dir).filter((f) => !EXCLUDE.some((re) => re.test(f.path)));
  const entries = files.map((f) => ({ name: f.path, data: readFileSync(join(dir, f.path)) }));
  const buf = createZip(entries);
  mkdirSync(RELEASES, { recursive: true });
  const file = zipName(game, target, version);
  const out = join(RELEASES, file);
  writeFileSync(out, buf);

  // verify what was written
  const problems = [];
  const read = readZip(readFileSync(out));
  const names = new Set(read.map((e) => e.name));
  if (!names.has('index.html')) problems.push('index.html is not at the root of the archive');
  for (const e of entries) if (!names.has(e.name)) problems.push(`missing in archive: ${e.name}`);
  if (read.length !== entries.length) problems.push(`archive has ${read.length} entries, expected ${entries.length}`);
  for (const e of read) {
    if (!e.crcOk) problems.push(`CRC mismatch: ${e.name}`);
    if (EXCLUDE.some((re) => re.test(e.name))) problems.push(`excluded file in archive: ${e.name}`);
    if (e.name.includes('\\') || e.name.startsWith('/')) problems.push(`bad path in archive: ${e.name}`);
  }
  const original = new Map(entries.map((e) => [e.name, e.data]));
  for (const e of read) if (original.has(e.name) && !original.get(e.name).equals(e.data)) problems.push(`content differs: ${e.name}`);

  const zip = { file, bytes: statSync(out).size, entries: read.length, uncompressedBytes: entries.reduce((s, e) => s + e.data.length, 0), verified: problems.length === 0 };
  const statuses = problems.length ? ['FAILED'] : [...v.statuses.slice(0, 1), 'PACKAGE_VALIDATED', ...v.statuses.slice(1)];
  if (problems.length) for (const p of problems) console.error(`  ZIP ERROR ${p}`);
  else console.log(`  ZIP releases/${file} (${(zip.bytes / 1024).toFixed(1)} KB, ${zip.entries} files) verified`);
  return updateTargetRecord(target.id, { ...rest, fileCount: v.files.length, errors: [...v.errors, ...problems], zip, statuses });
}
