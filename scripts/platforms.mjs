/**
 * Build-time description of every platform target. Single source of truth for
 * vite.config.ts (which SDK <script> tags go into index.html, which adapter
 * '@platform' resolves to) and for the Node build / validate / zip / report
 * scripts. Runtime behaviour lives in src/platforms/<platform>/.
 *
 * SDK facts were checked against the official documentation on 2026-12-21:
 *   CrazyGames        https://docs.crazygames.com/sdk/intro/  (+ /sdk/game, /sdk/video-ads, /sdk/data, /requirements/*)
 *   GamePix           https://partners.gamepix.com/sdk/doc/javascript
 *   Poki              https://developers.poki.com/guide/sdk-html5
 *   GameDistribution  https://github.com/GameDistribution/GD-HTML5 (README + wiki)
 *   itch.io           https://itch.io/docs/creators/html5
 */

/** @typedef {'crazygames' | 'gamepix' | 'poki' | 'gamedistribution' | 'itch' | 'web' | 'local'} PlatformName */

export const SDK_URLS = {
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  gamepix: 'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',
  poki: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js',
  gamedistribution: 'https://html5.api.gamedistribution.com/main.min.js',
};

/** Hosts a build may contact, per platform (used by validation and the browser tests). */
export const SDK_HOSTS = {
  crazygames: ['sdk.crazygames.com'],
  gamepix: ['integration.gamepix.com'],
  poki: ['game-cdn.poki.com'],
  gamedistribution: ['html5.api.gamedistribution.com'],
};

export const PLATFORMS = /** @type {const} */ (['crazygames', 'gamepix', 'poki', 'gamedistribution', 'itch', 'web', 'local']);

/**
 * Production targets. A target is one platform in one configuration; CrazyGames
 * has two (Basic Launch is the default and keeps the existing lightweight build).
 * `env` is applied on top of .env.<platform> when building the target.
 */
export const TARGETS = [
  { id: 'crazygames', platform: 'crazygames', label: 'CrazyGames (Basic Launch)', env: { VITE_CRAZYGAMES_LAUNCH: 'basic' } },
  { id: 'crazygames-full', platform: 'crazygames', label: 'CrazyGames (Full Launch)', env: { VITE_CRAZYGAMES_LAUNCH: 'full' } },
  { id: 'gamepix', platform: 'gamepix', label: 'GamePix', env: {} },
  { id: 'poki', platform: 'poki', label: 'Poki', env: {} },
  { id: 'gamedistribution', platform: 'gamedistribution', label: 'GameDistribution', env: {} },
  { id: 'itch', platform: 'itch', label: 'itch.io', env: {} },
  { id: 'web', platform: 'web', label: 'Standalone web', env: {} },
];

export const DOCS = {
  crazygames: 'https://docs.crazygames.com/',
  gamepix: 'https://partners.gamepix.com/sdk/doc/javascript',
  poki: 'https://developers.poki.com/guide/sdk-html5',
  gamedistribution: 'https://github.com/GameDistribution/GD-HTML5',
  itch: 'https://itch.io/docs/creators/html5',
  web: '',
  local: '',
};

/**
 * How much of each integration could be checked against official docs (2026-12-21).
 * 'partial' => the build is reported SDK_UNVERIFIED; see docs/SDK_INTEGRATION.md.
 */
export const SDK_VERIFICATION = {
  crazygames: { level: 'documented', note: 'SDK v3 pages and requirements read; game.happytime() not re-confirmed (called only if present)' },
  gamepix: { level: 'documented', note: 'SDK v3 manual lifecycle, ads, events and storage read; ZIP layout and size limits are not documented' },
  poki: { level: 'partial', note: 'Only the HTML5 SDK guide page was readable; requirements / ads / audio pages were not verified' },
  gamedistribution: { level: 'partial', note: 'GitHub README + wiki (last edited 2021-2022); interstitial promise and reward-event ordering not documented' },
  itch: { level: 'documented', note: 'No SDK; ZIP rules from the itch.io HTML5 docs' },
  web: { level: 'not-applicable', note: 'No SDK' },
  local: { level: 'not-applicable', note: 'Development simulator' },
};

/** Strings that only exist in a bundle when that platform's adapter or SDK is included. */
export const SDK_MARKERS = {
  crazygames: ['sdk.crazygames.com', '[CrazyGames]'],
  gamepix: ['integration.gamepix.com', '[GamePix]', 'GamePixConfig'],
  poki: ['game-cdn.poki.com', '[Poki]', 'PokiSDK'],
  gamedistribution: ['html5.api.gamedistribution.com', '[GameDistribution]', 'GD_OPTIONS'],
  local: ['SIMULATED', 'Local SDK simulator', 'sb-sim-ad'],
};

/** Platforms whose builds must be tested on the real portal before release. */
export const PORTAL_TEST = ['crazygames', 'gamepix', 'poki', 'gamedistribution', 'itch'];

export function isPlatform(name) {
  return PLATFORMS.includes(name);
}

export function findTarget(id) {
  return TARGETS.find((t) => t.id === id) ?? null;
}

/**
 * Which SDK script URLs the built index.html must (required) and may (allowed) contain.
 * GameDistribution's loader is injected at runtime by its adapter (the official snippet
 * does the same), so its URL is expected in the JavaScript bundle instead of the HTML.
 * @param {PlatformName} platform
 * @param {Record<string, string>} env
 */
export function expectedSdk(platform, env) {
  switch (platform) {
    case 'crazygames': {
      const full = env.VITE_CRAZYGAMES_LAUNCH === 'full';
      const withSdk = full || env.VITE_CRAZYGAMES_SDK === 'true';
      return { html: withSdk ? [SDK_URLS.crazygames] : [], bundle: [], optional: !full };
    }
    case 'gamepix':
      return { html: [SDK_URLS.gamepix], bundle: [], optional: false };
    case 'poki':
      return { html: [SDK_URLS.poki], bundle: [], optional: false };
    case 'gamedistribution':
      return { html: [], bundle: [SDK_URLS.gamedistribution], optional: false };
    default:
      return { html: [], bundle: [], optional: false };
  }
}

/**
 * Tags injected at the top of <head> for the platform. Only the selected
 * platform's SDK is ever written into the page.
 * @param {PlatformName} platform
 * @param {Record<string, string>} env
 * @returns {{ tag: string, attrs?: Record<string, string>, children?: string }[]}
 */
export function headTags(platform, env) {
  const { html } = expectedSdk(platform, env);
  const tags = [];
  if (platform === 'gamepix') {
    // GamePix: the config must exist before the SDK, and the SDK must load before the game bundle and any storage access.
    tags.push({ tag: 'script', children: "window.GamePixConfig = { lifecycle: 'manual' };" });
  }
  for (const src of html) tags.push({ tag: 'script', attrs: { src } });
  return tags;
}

/**
 * Validates the public configuration of a target. Returns a list of problems;
 * an empty list means the target may be built for production.
 * @param {PlatformName} platform
 * @param {Record<string, string>} env
 */
export function configProblems(platform, env) {
  const problems = [];
  if (env.VITE_PLATFORM && env.VITE_PLATFORM !== platform) problems.push(`VITE_PLATFORM is "${env.VITE_PLATFORM}" but the build target is "${platform}"`);
  if (platform === 'crazygames' && !['basic', 'full', undefined, ''].includes(env.VITE_CRAZYGAMES_LAUNCH)) problems.push('VITE_CRAZYGAMES_LAUNCH must be "basic" or "full"');
  if (platform === 'gamedistribution') {
    const id = (env.VITE_GD_GAME_ID ?? '').trim();
    // the docs call it the game hash from the control panel; its exact format is not documented, so only presence is checked
    if (!id) problems.push('VITE_GD_GAME_ID is empty: copy the game id (game hash) from your GameDistribution control panel into .env.gamedistribution.local');
    else if (/\s|[<>"']/.test(id)) problems.push(`VITE_GD_GAME_ID "${id}" contains spaces or markup characters`);
  }
  if (platform === 'local') problems.push('"local" is a development-only platform and has no production build');
  return problems;
}
