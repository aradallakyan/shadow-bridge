import { defineConfig, loadEnv, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { configProblems, headTags, isPlatform, type PlatformName } from './scripts/platforms.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const srcDir = fileURLToPath(new URL('./src', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * One build = one platform. The platform comes from VITE_PLATFORM (set by
 * .env.<mode>, e.g. `vite build --mode poki`, or by scripts/build-platform.mjs).
 * '@platform' resolves to that platform's adapter only, and only that platform's
 * SDK tag is written into index.html, so other SDKs can never enter the bundle.
 */
export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, root, 'VITE_');
  // dev server -> local simulator; build and `vite preview` -> the default CrazyGames (Basic Launch) target
  const platform = (env.VITE_PLATFORM || (command === 'serve' && !isPreview ? 'local' : 'crazygames')) as PlatformName;
  if (!isPlatform(platform)) throw new Error(`Unknown VITE_PLATFORM "${platform}"`);
  if (command === 'build' && platform === 'local') throw new Error('"local" is the development simulator and cannot be built for production');
  if (command === 'build') {
    // a missing GameDistribution id is reported as CONFIG_REQUIRED by the build scripts and blocks its release, not the build
    const problems = configProblems(platform, env).filter((p) => !p.startsWith('VITE_GD_GAME_ID is empty'));
    if (problems.length) throw new Error(`Invalid configuration for ${platform}:\n - ${problems.join('\n - ')}`);
  }
  const target = process.env.SB_BUILD_TARGET || platform;

  const platformHtml: Plugin = {
    name: 'shadow-bridge-platform-html',
    transformIndexHtml: {
      order: 'pre',
      handler: () => headTags(platform, env).map((t) => ({ ...t, injectTo: 'head-prepend' as const })),
    },
  };

  return {
    base: './',
    plugins: [platformHtml],
    resolve: {
      alias: [
        { find: /^@platform$/, replacement: `${srcDir}/platforms/${platform}/index.ts` },
        { find: '@', replacement: srcDir },
      ],
    },
    define: {
      __GAME_ID__: JSON.stringify('shadow-bridge'),
      __STANDALONE__: JSON.stringify(true),
      __APP_VERSION__: JSON.stringify(pkg.version),
      __GAME_TITLE__: JSON.stringify('Shadow Bridge'),
      'import.meta.env.VITE_PLATFORM': JSON.stringify(platform),
    },
    server: { port: 5174 },
    build: {
      outDir: `dist/${target}`,
      emptyOutDir: true,
      target: 'es2020',
      chunkSizeWarningLimit: 650,
      sourcemap: false,
      assetsInlineLimit: 4096,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/three')) return 'three';
            if (id.includes('node_modules/gsap')) return 'gsap';
            return undefined;
          },
        },
      },
    },
    worker: { format: 'es' as const },
    esbuild: { drop: command === 'build' ? (['debugger'] as 'debugger'[]) : [] },
  };
});
