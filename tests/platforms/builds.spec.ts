import { expect, test, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { SDK_HOSTS, SDK_URLS, TARGETS, type BuildTarget } from '../../scripts/platforms.mjs';

/**
 * Production-build browser checks. "MOCKED SDK" tests replace the platform SDK
 * with a small in-test fake that records calls: they prove the game calls the
 * documented APIs in the right order, not that the real portal accepts the build.
 */

const ALL_SDK_HOSTS = Object.values(SDK_HOSTS).flat();

interface Watch {
  errors: string[];
  externalHosts: Set<string>;
}

/** Records page errors and every external host the page tries to contact; blocks all external requests. */
async function watch(page: Page, mocks: Record<string, string> = {}): Promise<Watch> {
  const w: Watch = { errors: [], externalHosts: new Set() };
  page.on('pageerror', (e) => w.errors.push(String(e)));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'localhost') return route.continue();
    w.externalHosts.add(url.hostname);
    const mock = mocks[route.request().url()];
    if (mock) return route.fulfill({ status: 200, contentType: 'text/javascript', body: mock });
    return route.abort('blockedbyclient');
  });
  return w;
}

async function open(page: Page, target: BuildTarget): Promise<void> {
  await page.goto(`/${target.id}/index.html`);
  await expect(page.locator('.pd-welcome__title')).toBeVisible({ timeout: 25_000 });
}

const calls = (page: Page) => page.evaluate(() => (window as unknown as { __sdkCalls: string[] }).__sdkCalls ?? []);

for (const target of TARGETS) {
  test.describe(target.label, () => {
    test.skip(!existsSync(`dist/${target.id}/index.html`), `dist/${target.id} not built (run npm run build:all)`);

    test('boots with every external request blocked (ad blocker / offline) and contacts only its own SDK host', async ({ page }) => {
      const w = await watch(page);
      await open(page, target);
      await page.getByRole('button', { name: 'New game' }).click();
      await expect(page.locator('.pd-board')).toBeVisible();
      const own = new Set(SDK_HOSTS[target.platform as keyof typeof SDK_HOSTS] ?? []);
      for (const host of w.externalHosts) expect(own.has(host), `unexpected request to ${host}`).toBe(true);
      for (const host of ALL_SDK_HOSTS) if (!own.has(host)) expect(w.externalHosts.has(host)).toBe(false);
      if (target.platform === 'itch' || target.platform === 'web') expect([...w.externalHosts]).toEqual([]);
      expect(w.errors).toEqual([]);
    });

    test('fits the iframe without scrollbars and keys do not scroll the page', async ({ page }) => {
      await watch(page);
      for (const [width, height] of [
        [640, 480],
        [800, 450],
        [390, 700],
      ]) {
        await page.setViewportSize({ width, height });
        await open(page, target);
        const overflow = await page.evaluate(() => {
          const s = document.scrollingElement!;
          return { x: s.scrollWidth - s.clientWidth, y: s.scrollHeight - s.clientHeight };
        });
        expect(overflow, `${width}x${height}`).toEqual({ x: 0, y: 0 });
      }
      await page.getByRole('button', { name: 'New game' }).click();
      for (const key of ['ArrowDown', 'Space', 'PageDown']) await page.keyboard.press(key);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });
  });
}

// ------------------------------------------------------------------ MOCKED SDK lifecycle checks

const MOCK_PRELUDE = 'window.__sdkCalls = window.__sdkCalls || []; const __c = (n) => window.__sdkCalls.push(n);';

const POKI_MOCK = `${MOCK_PRELUDE}
window.PokiSDK = {
  init: () => (__c('init'), Promise.resolve()),
  gameLoadingFinished: () => __c('gameLoadingFinished'),
  gameplayStart: () => __c('gameplayStart'),
  gameplayStop: () => __c('gameplayStop'),
  commercialBreak: (cb) => (__c('commercialBreak'), cb && cb(), Promise.resolve()),
  rewardedBreak: (cb) => (__c('rewardedBreak'), cb && cb(), Promise.resolve(false)),
};`;

const GAMEPIX_MOCK = `${MOCK_PRELUDE}
__c('config:' + (window.GamePixConfig && window.GamePixConfig.lifecycle));
window.GamePix = {
  lifecycle: {
    loading: (p) => __c('loading:' + p),
    loaded: () => (__c('loaded'), Promise.resolve({})),
    gameStart: () => (__c('gameStart'), true),
  },
  ads: {
    interstitial: () => (__c('interstitial'), Promise.resolve({ success: true })),
    reward: () => (__c('reward'), Promise.resolve({ success: false })),
  },
  events: { on: (n) => __c('on:' + n), off: () => {} },
  happyMoment: () => __c('happyMoment'),
};`;

const CRAZY_MOCK = `${MOCK_PRELUDE}
const SDK = {
  environment: 'uninitialized',
  init: () => (__c('init'), SDK.environment = 'local', Promise.resolve()),
  game: {
    loadingStart: () => __c('loadingStart'),
    loadingStop: () => __c('loadingStop'),
    gameplayStart: () => __c('gameplayStart'),
    gameplayStop: () => __c('gameplayStop'),
    settings: { muteAudio: false },
    addSettingsChangeListener: () => __c('settingsListener'),
  },
  ad: { requestAd: (t, cb) => (__c('ad:' + t), cb.adError({ code: 'unfilled', message: 'mock' })) },
  data: {
    getItem: (k) => (__c('data.get'), localStorage.getItem('mock-cg:' + k)),
    setItem: (k, v) => (__c('data.set'), localStorage.setItem('mock-cg:' + k, v)),
    removeItem: (k) => localStorage.removeItem('mock-cg:' + k),
  },
};
window.CrazyGames = { SDK };`;

test.describe('MOCKED SDK (integration logic only, not a portal test)', () => {
  test('Poki: init -> gameLoadingFinished -> gameplayStart on play, gameplayStop on pause', async ({ page }) => {
    test.skip(!existsSync('dist/poki/index.html'), 'dist/poki not built');
    await watch(page, { [SDK_URLS.poki]: POKI_MOCK });
    await open(page, { id: 'poki' } as BuildTarget);
    await page.getByRole('button', { name: 'New game' }).click();
    await expect.poll(() => calls(page)).toContain('gameplayStart');
    // the first-run tutorial covers the board, so press the HUD pause button directly
    await page.locator('[title="Pause (Esc)"]').dispatchEvent('click');
    await expect.poll(() => calls(page)).toContain('gameplayStop');
    const c = await calls(page);
    expect(c.slice(0, 3)).toEqual(['init', 'gameLoadingFinished', 'gameplayStart']);
    expect(c.filter((x) => x === 'gameplayStart').length).toBe(1);
  });

  test('GamePix: manual config before the SDK, loading -> loaded -> gameStart, pause/resume handlers registered', async ({ page }) => {
    test.skip(!existsSync('dist/gamepix/index.html'), 'dist/gamepix not built');
    await watch(page, { [SDK_URLS.gamepix]: GAMEPIX_MOCK });
    await open(page, { id: 'gamepix' } as BuildTarget);
    await page.getByRole('button', { name: 'New game' }).click();
    await expect.poll(() => calls(page)).toContain('gameStart');
    const c = await calls(page);
    expect(c[0]).toBe('config:manual');
    expect(c).toEqual(expect.arrayContaining(['on:pause', 'on:resume', 'loading:10', 'loading:100', 'loaded']));
    expect(c.indexOf('loaded')).toBeLessThan(c.indexOf('gameStart'));
  });

  test('CrazyGames Full: init -> loadingStart/Stop -> gameplayStart, saves go through the data module', async ({ page }) => {
    test.skip(!existsSync('dist/crazygames-full/index.html'), 'dist/crazygames-full not built');
    await watch(page, { [SDK_URLS.crazygames]: CRAZY_MOCK });
    await open(page, { id: 'crazygames-full' } as BuildTarget);
    await page.getByRole('button', { name: 'New game' }).click();
    await expect.poll(() => calls(page)).toContain('gameplayStart');
    const c = await calls(page);
    expect(c[0]).toBe('init');
    expect(c).toEqual(expect.arrayContaining(['loadingStart', 'loadingStop', 'settingsListener', 'data.get', 'data.set']));
    expect(c.indexOf('loadingStart')).toBeLessThan(c.indexOf('loadingStop'));
    expect(c.indexOf('loadingStop')).toBeLessThan(c.indexOf('gameplayStart'));
  });

  test('CrazyGames Basic: SDK lifecycle events only, no ads and no data module', async ({ page }) => {
    test.skip(!existsSync('dist/crazygames/index.html'), 'dist/crazygames not built');
    await watch(page, { [SDK_URLS.crazygames]: CRAZY_MOCK });
    await open(page, { id: 'crazygames' } as BuildTarget);
    await page.getByRole('button', { name: 'New game' }).click();
    await expect.poll(() => calls(page)).toContain('gameplayStart');
    const c = await calls(page);
    expect(c[0]).toBe('init');
    expect(c.indexOf('loadingStart')).toBeLessThan(c.indexOf('loadingStop'));
    expect(c.indexOf('loadingStop')).toBeLessThan(c.indexOf('gameplayStart'));
    expect(c.filter((x) => x.startsWith('ad:') || x.startsWith('data.'))).toEqual([]);
  });

  test('Poki: a rewarded hint is granted only when rewardedBreak resolves true; the game pauses during the ad', async ({ page }) => {
    test.skip(!existsSync('dist/poki/index.html'), 'dist/poki not built');
    // the mock ad lasts 400 ms and records whether the game reported gameplay as stopped meanwhile
    const mock = POKI_MOCK.replace(
      "rewardedBreak: (cb) => (__c('rewardedBreak'), cb && cb(), Promise.resolve(false)),",
      `rewardedBreak: (cb) => { __c('rewardedBreak'); cb && cb();
        return new Promise((r) => setTimeout(() => { __c('adEnd'); r(window.__rewardResult === true); }, 400)); },`,
    );
    await watch(page, { [SDK_URLS.poki]: mock });
    await page.addInitScript(() => localStorage.setItem('puzzle-dimensions:shadow-bridge:v1', JSON.stringify({ tutorialCompleted: true })));
    await open(page, { id: 'poki' } as BuildTarget);
    await page.getByRole('button', { name: 'New game' }).click();
    const hint = page.locator('[title="Hint (H)"]');
    const toast = page.locator('.pd-toast');
    // two free hints per level
    for (let i = 0; i < 2; i++) {
      await hint.click();
      await expect(toast).toContainText('Hint:');
      await expect(hint).toBeEnabled();
    }
    // third hint needs an ad: unsuccessful ad -> no hint
    await page.evaluate(() => ((window as unknown as { __rewardResult: boolean }).__rewardResult = false));
    await hint.click();
    await expect(toast).toContainText('no hint');
    let c = await calls(page);
    const adAt = c.lastIndexOf('rewardedBreak');
    // gameplay is stopped before the break is requested and resumed only after it ended
    expect(c.slice(adAt - 1)).toEqual(['gameplayStop', 'rewardedBreak', 'adEnd', 'gameplayStart']);
    // successful ad -> hint
    await page.evaluate(() => ((window as unknown as { __rewardResult: boolean }).__rewardResult = true));
    await hint.click();
    await expect(toast).toContainText('Hint:');
    c = await calls(page);
    expect(c.filter((x) => x === 'rewardedBreak')).toHaveLength(2);
  });

  test('existing progress in localStorage is kept (save keys unchanged)', async ({ page }) => {
    test.skip(!existsSync('dist/web/index.html'), 'dist/web not built');
    await watch(page);
    await open(page, { id: 'web' } as BuildTarget);
    await page.getByRole('button', { name: 'New game' }).click();
    await expect(page.locator('.pd-board')).toBeVisible();
    const keys = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(keys).toEqual(expect.arrayContaining(['puzzle-dimensions:shadow-bridge:v1']));
  });
});
