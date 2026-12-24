/**
 * Validates one built target in dist/<target>/: structure, relative paths,
 * referenced files (case-sensitive), SDK isolation, development leftovers and size.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';
import { configProblems, expectedSdk, PORTAL_TEST, SDK_HOSTS, SDK_MARKERS, SDK_URLS, SDK_VERIFICATION } from '../platforms.mjs';
import { distDir, targetEnv } from './project.mjs';

const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt']);
const FORBIDDEN_FILES = [/\.map$/i, /(^|\/)\.env/i, /(^|\/)\.DS_Store$/i, /(^|\/)__MACOSX(\/|$)/, /\.tsx?$/i, /(^|\/)node_modules\//, /(^|\/)\.git(\/|$)/, /\.md$/i];
/** External hosts that may appear as plain strings in library code (XML namespaces etc.) and are never contacted. */
const HARMLESS_HOSTS = ['www.w3.org', 'github.com', 'threejs.org', 'gsap.com', 'greensock.com', 'creativecommons.org'];

export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push({ path: relative(dir, p).split(sep).join('/'), size: statSync(p).size });
    }
  };
  walk(dir);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function ext(p) {
  const i = p.lastIndexOf('.');
  return i < 0 ? '' : p.slice(i).toLowerCase();
}

/** Case-sensitive existence check (Windows / macOS file systems are case-insensitive, portals are not). */
function existsExact(root, relPath) {
  let dir = root;
  for (const part of relPath.split('/')) {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return false;
    if (!readdirSync(dir).includes(part)) return false;
    dir = join(dir, part);
  }
  return true;
}

function htmlRefs(html) {
  const refs = [];
  const re = /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html))) refs.push(m[1]);
  return refs;
}

function cssRefs(css) {
  const refs = [];
  const re = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;
  let m;
  while ((m = re.exec(css))) if (!m[1].startsWith('data:')) refs.push(m[1]);
  return refs;
}

/**
 * @param {import('../platforms.mjs').BuildTarget} target
 */
export function validateTarget(target) {
  const dir = distDir(target);
  const env = targetEnv(target);
  const result = {
    target: target.id,
    platform: target.platform,
    label: target.label,
    dist: `dist/${target.id}`,
    built: existsSync(join(dir, 'index.html')),
    files: [],
    totalBytes: 0,
    errors: [],
    warnings: [],
    configProblems: configProblems(target.platform, env),
    sdk: {
      expectedInHtml: [],
      expectedInBundle: [],
      verification: SDK_VERIFICATION[target.platform],
      isolation: {},
    },
    externalHosts: [],
    statuses: [],
  };
  if (!result.built) {
    result.errors.push(`dist/${target.id}/index.html not found: run the build first`);
    result.statuses = ['FAILED'];
    return result;
  }

  const files = listFiles(dir);
  result.files = files;
  result.totalBytes = files.reduce((s, f) => s + f.size, 0);
  for (const f of files) if (FORBIDDEN_FILES.some((re) => re.test(f.path))) result.errors.push(`forbidden file in build: ${f.path}`);
  if (result.totalBytes > 50 * 1024 * 1024) result.warnings.push('build is larger than 50 MB');

  const texts = files.filter((f) => TEXT_EXT.has(ext(f.path))).map((f) => ({ ...f, text: readFileSync(join(dir, f.path), 'utf8') }));
  const all = texts.map((t) => t.text).join('\n');
  const html = readFileSync(join(dir, 'index.html'), 'utf8');

  // --- SDK presence and isolation
  const expected = expectedSdk(target.platform, env);
  result.sdk.expectedInHtml = expected.html;
  result.sdk.expectedInBundle = expected.bundle;
  for (const url of expected.html) if (!html.includes(`src="${url}"`)) result.errors.push(`index.html must load ${url}`);
  for (const url of expected.bundle) if (!all.includes(url)) result.errors.push(`bundle must reference ${url}`);
  const allowedSdkUrls = new Set([...expected.html, ...expected.bundle]);
  for (const [platform, markers] of Object.entries(SDK_MARKERS)) {
    const found = markers.filter((m) => all.includes(m));
    result.sdk.isolation[platform] = found.length > 0;
    if (platform !== target.platform && found.length) result.errors.push(`SDK isolation: ${platform} code found in the ${target.id} build (${found.join(', ')})`);
  }
  for (const [platform, url] of Object.entries(SDK_URLS)) {
    if (!allowedSdkUrls.has(url) && html.includes(url)) result.errors.push(`index.html loads the ${platform} SDK, which this target must not include`);
  }
  if (target.platform in SDK_MARKERS && !result.sdk.isolation[target.platform]) result.errors.push(`the ${target.platform} adapter is missing from the bundle`);

  // --- references: relative, existing, case-correct
  const checkRef = (from, ref) => {
    if (/^(data:|blob:|#|mailto:|javascript:)/i.test(ref)) return;
    if (/^https?:\/\//i.test(ref)) {
      if (!allowedSdkUrls.has(ref)) result.errors.push(`${from}: external resource not allowed: ${ref}`);
      return;
    }
    if (ref.startsWith('/')) {
      result.errors.push(`${from}: absolute path "${ref}" (portals serve games from a sub-folder; use relative paths)`);
      return;
    }
    const clean = ref.split(/[?#]/)[0];
    const resolved = posix.normalize(posix.join(posix.dirname(from), clean));
    if (resolved.startsWith('..')) result.errors.push(`${from}: reference outside the build folder: ${ref}`);
    else if (!existsExact(dir, resolved)) result.errors.push(`${from}: missing or wrongly-cased file: ${ref}`);
  };
  for (const ref of htmlRefs(html)) checkRef('index.html', ref);
  for (const t of texts.filter((x) => ext(x.path) === '.css')) for (const ref of cssRefs(t.text)) checkRef(t.path, ref);
  // JS chunks import each other relatively; check the asset names Vite wrote into them
  for (const t of texts.filter((x) => ext(x.path) === '.js')) {
    const re = /["'`](\.{0,2}\/?assets\/[A-Za-z0-9_.\-/]+\.[a-z0-9]+)["'`]/g;
    let m;
    while ((m = re.exec(t.text))) {
      const ref = m[1].replace(/^\//, '');
      const fromDir = posix.dirname(t.path);
      const viaFile = posix.normalize(posix.join(fromDir, ref));
      const viaRoot = posix.normalize(ref.replace(/^\.\//, ''));
      if (m[1].startsWith('/')) result.errors.push(`${t.path}: absolute asset path ${m[1]}`);
      else if (!existsExact(dir, viaFile) && !existsExact(dir, viaRoot)) result.errors.push(`${t.path}: missing asset ${m[1]}`);
    }
  }

  // --- development leftovers
  for (const t of texts) {
    if (/\blocalhost\b|127\.0\.0\.1/.test(t.text)) result.errors.push(`${t.path}: contains a localhost address`);
    if (/@vite\/client|\/@fs\/|import\.meta\.hot/.test(t.text)) result.errors.push(`${t.path}: contains Vite dev-server code`);
  }

  // --- external hosts mentioned anywhere (informational unless they are SDK hosts of other platforms)
  const hosts = new Set();
  for (const m of all.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) hosts.add(m[1].toLowerCase());
  const own = new Set(SDK_HOSTS[target.platform] ?? []);
  result.externalHosts = [...hosts].sort();
  for (const h of hosts) {
    if (own.has(h) || HARMLESS_HOSTS.includes(h)) continue;
    const otherSdk = Object.entries(SDK_HOSTS).find(([, list]) => list.includes(h));
    if (otherSdk) continue; // already reported by the isolation check
    result.warnings.push(`external host mentioned in the bundle (not loaded by the game, review if unexpected): ${h}`);
  }

  // --- statuses
  if (result.errors.length) result.statuses.push('FAILED');
  else {
    result.statuses.push('BUILD_PASSED');
    if (result.configProblems.length) result.statuses.push('CONFIG_REQUIRED');
    if (SDK_VERIFICATION[target.platform]?.level === 'partial') result.statuses.push('SDK_UNVERIFIED');
    if (PORTAL_TEST.includes(target.platform)) result.statuses.push('PORTAL_TEST_REQUIRED');
  }
  return result;
}

export function releasable(result) {
  return result.built && result.errors.length === 0 && result.configProblems.length === 0;
}

