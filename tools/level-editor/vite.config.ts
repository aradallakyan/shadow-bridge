import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

/** Development-only level editor. Never part of production builds. */
const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  publicDir: false,
  resolve: { alias: { '@': `${projectRoot}src` } },
  define: {
    __GAME_ID__: 'null',
    __STANDALONE__: 'false',
    __APP_VERSION__: JSON.stringify('editor'),
    __GAME_TITLE__: JSON.stringify('Level Editor'),
  },
  server: { port: 5180, fs: { allow: [projectRoot] } },
  worker: { format: 'es' },
});
