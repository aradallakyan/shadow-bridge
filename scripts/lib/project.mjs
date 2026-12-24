/**
 * Project-level helpers shared by the build / validate / zip / report scripts.
 * Everything here is plain Node (no shell, no platform-specific commands), so
 * the scripts behave the same on Windows, macOS and Linux.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { findTarget, TARGETS } from '../platforms.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST = join(ROOT, 'dist');
export const RELEASES = join(ROOT, 'releases');
export const REPORTS = join(ROOT, 'reports');

/**
 * Games this repository can build. The scripts take --game so a future game can
 * be added here (with its own entry, env files and adapters) without touching them.
 */
export const GAMES = {
  'shadow-bridge': { title: 'Shadow Bridge', slug: 'shadow-bridge' },
};

export function packageInfo() {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  return { name: pkg.name, version: pkg.version };
}

/** Parses `--key value`, `--key=value` and `--flag`; positional args are returned in `_`. */
export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      out._.push(a);
      continue;
    }
    const [k, v] = a.slice(2).split('=');
    if (v !== undefined) out[k] = v;
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) out[k] = argv[++i];
    else out[k] = true;
  }
  return out;
}

export function resolveGame(args) {
  const id = typeof args.game === 'string' ? args.game : 'shadow-bridge';
  const game = GAMES[id];
  if (!game) throw new Error(`Unknown game "${id}". Known games: ${Object.keys(GAMES).join(', ')}`);
  return game;
}

/**
 * Resolves the target ids named on the command line (positional or --platform /
 * --target). 'all' or nothing (when allowAll) means every production target.
 * "crazygames:basic" / "crazygames:full" are accepted as aliases.
 */
export function resolveTargets(args, { allowAll = true } = {}) {
  const raw = [...args._, ...(typeof args.platform === 'string' ? [args.platform] : []), ...(typeof args.target === 'string' ? [args.target] : [])]
    .flatMap((s) => s.split(','))
    .filter(Boolean);
  if (raw.length === 0 || raw.includes('all')) {
    if (!allowAll && raw.length === 0) throw new Error('Name a target, e.g. crazygames, crazygames-full, gamepix, poki, gamedistribution, itch, web');
    return TARGETS;
  }
  return raw.map((name) => {
    const id = name === 'crazygames:basic' ? 'crazygames' : name === 'crazygames:full' ? 'crazygames-full' : name;
    const t = findTarget(id);
    if (!t) throw new Error(`Unknown target "${name}". Targets: ${TARGETS.map((x) => x.id).join(', ')}`);
    return t;
  });
}

/**
 * The exact environment Vite will see for a target: .env, .env.<platform>,
 * .env.<platform>.local, then the target's own overrides (e.g. Full Launch).
 */
export function targetEnv(target) {
  const fileEnv = loadEnv(target.platform, ROOT, 'VITE_');
  return { ...fileEnv, ...target.env, VITE_PLATFORM: target.platform };
}

export function distDir(target) {
  return join(DIST, target.id);
}

export function zipName(game, target, version) {
  return `${game.slug}-${target.id}-v${version}.zip`;
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
