#!/usr/bin/env node
/** Regenerates reports/build-report.json and reports/build-report.md from the stored per-target results. */
import { generateReport } from './lib/report.mjs';

const report = generateReport();
for (const t of report.targets) console.log(`${String(t.target).padEnd(18)} ${(t.statuses ?? []).join(', ')}`);
console.log('\nreports/build-report.md written');
