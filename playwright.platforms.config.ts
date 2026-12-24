import { defineConfig } from '@playwright/test';

/**
 * Browser tests against the PRODUCTION builds in dist/<target>/ (run `npm run build:all` first).
 * dist/ is served as a whole, so every game runs from a sub-folder exactly like on a portal.
 * SDKs are either blocked (ad-blocker / offline case) or replaced by in-test mocks:
 * these tests verify our integration logic, they are NOT a test on the real platform.
 */
export default defineConfig({
  testDir: './tests/platforms',
  timeout: 60_000,
  retries: 0,
  workers: 2,
  use: { baseURL: 'http://localhost:4190', trace: 'off', viewport: { width: 1280, height: 720 }, channel: 'chrome' },
  webServer: {
    command: 'node scripts/serve-dist.mjs dist 4190',
    url: 'http://localhost:4190/crazygames/index.html',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
