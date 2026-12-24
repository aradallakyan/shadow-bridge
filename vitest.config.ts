import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@platform$/, replacement: `${srcDir}/platforms/local/index.ts` },
      { find: '@', replacement: srcDir },
    ],
  },
  define: { __GAME_ID__: '"shadow-bridge"', __STANDALONE__: 'true', __APP_VERSION__: '"test"', __GAME_TITLE__: '"Shadow Bridge"' },
  test: {
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
