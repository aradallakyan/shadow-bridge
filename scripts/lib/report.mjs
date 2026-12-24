/**
 * Per-target results are stored in reports/targets/<target>.json by each step
 * (build, validate, zip) and merged into reports/build-report.json / .md.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOCS, TARGETS } from '../platforms.mjs';
import { formatBytes, packageInfo, REPORTS } from './project.mjs';

const TARGET_DIR = join(REPORTS, 'targets');

export function readTargetRecord(id) {
  const p = join(TARGET_DIR, `${id}.json`);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

/** Merges `patch` into the stored record of a target. */
export function updateTargetRecord(id, patch) {
  mkdirSync(TARGET_DIR, { recursive: true });
  const record = { ...(readTargetRecord(id) ?? { target: id }), ...patch, updatedAt: new Date().toISOString() };
  writeFileSync(join(TARGET_DIR, `${id}.json`), JSON.stringify(record, null, 2));
  return record;
}

const STATUS_HELP = {
  BUILD_PASSED: 'Built and passed automated validation (structure, paths, SDK isolation).',
  PACKAGE_VALIDATED: 'Release ZIP created and re-read: index.html at the root, all files intact.',
  CONFIG_REQUIRED: 'Public configuration missing (see problems); this target must not be released yet.',
  SDK_UNVERIFIED: 'Parts of the SDK behaviour could not be confirmed from official docs.',
  PORTAL_TEST_REQUIRED: 'Must be tested on the real portal (their QA tool / preview) before release.',
  FAILED: 'Build or validation failed.',
};

export function generateReport() {
  const { version, name } = packageInfo();
  const targets = TARGETS.map((t) => readTargetRecord(t.id) ?? { target: t.id, platform: t.platform, label: t.label, statuses: ['NOT_BUILT'] });
  const report = {
    project: name,
    version,
    generatedAt: new Date().toISOString(),
    note: 'Automated checks only. Mocked or local verification is not platform approval; every portal build needs real portal testing.',
    statusLegend: STATUS_HELP,
    targets,
  };
  mkdirSync(REPORTS, { recursive: true });
  writeFileSync(join(REPORTS, 'build-report.json'), JSON.stringify(report, null, 2));

  const lines = [
    `# Build report - ${name} v${version}`,
    '',
    `Generated ${report.generatedAt}.`,
    '',
    `> ${report.note}`,
    '',
    '| Target | Status | Build size | ZIP | SDK in build |',
    '|---|---|---|---|---|',
  ];
  for (const r of targets) {
    const zip = r.zip ? `${r.zip.file} (${formatBytes(r.zip.bytes)})` : '-';
    const size = r.totalBytes ? formatBytes(r.totalBytes) : '-';
    const sdk = r.sdk ? [...(r.sdk.expectedInHtml ?? []), ...(r.sdk.expectedInBundle ?? [])].map((u) => u.replace(/^https:\/\//, '')).join(', ') || 'none' : '-';
    lines.push(`| ${r.label ?? r.target} (\`${r.target}\`) | ${(r.statuses ?? []).join(', ')} | ${size} | ${zip} | ${sdk} |`);
  }
  lines.push('', '## Details', '');
  for (const r of targets) {
    lines.push(`### ${r.label ?? r.target}`, '');
    if (r.platform && DOCS[r.platform]) lines.push(`Docs: ${DOCS[r.platform]}`, '');
    if (r.sdk?.verification) lines.push(`SDK verification: **${r.sdk.verification.level}** - ${r.sdk.verification.note}`, '');
    if (r.build) lines.push(`Build: ${r.build.ok ? 'ok' : 'FAILED'} in ${(r.build.ms / 1000).toFixed(1)} s`, '');
    for (const p of r.configProblems ?? []) lines.push(`- CONFIG: ${p}`);
    for (const e of r.errors ?? []) lines.push(`- ERROR: ${e}`);
    for (const w of r.warnings ?? []) lines.push(`- warning: ${w}`);
    if (r.sdk?.isolation) {
      const present = Object.entries(r.sdk.isolation)
        .filter(([, v]) => v)
        .map(([k]) => k);
      lines.push(`- Platform code present: ${present.join(', ') || 'none'}`);
    }
    if (r.zip) lines.push(`- ZIP: releases/${r.zip.file}, ${r.zip.entries} files, ${formatBytes(r.zip.bytes)}, verified ${r.zip.verified ? 'yes' : 'NO'}`);
    lines.push('');
  }
  lines.push('## Status legend', '');
  for (const [k, v] of Object.entries(STATUS_HELP)) lines.push(`- **${k}**: ${v}`);
  lines.push('');
  writeFileSync(join(REPORTS, 'build-report.md'), lines.join('\n'));
  return report;
}

export function listTargetRecords() {
  if (!existsSync(TARGET_DIR)) return [];
  return readdirSync(TARGET_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(TARGET_DIR, f), 'utf8')));
}
