import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defaultClientConditions, defineConfig, loadEnv } from 'vite';

// The dev proxy follows the server's own port from the repository's `.env` (`PORT`), so plain
// `pnpm dev` works with any port there; SINF_SERVER_URL still overrides it.
const ROOT_ENV = loadEnv('development', fileURLToPath(new URL('../..', import.meta.url)), '');
const SERVER =
  process.env['SINF_SERVER_URL'] ??
  `http://localhost:${process.env['PORT'] ?? ROOT_ENV['PORT'] ?? '3000'}`;

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    // Workspace packages resolve to their TypeScript sources in dev and build. The list replaces Vite's
    // defaults, so they are added back (without `browser` Svelte would load its server build).
    conditions: ['@sinf/source', ...defaultClientConditions],
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': SERVER,
      '/content': SERVER,
      '/health': SERVER,
      '/ws': { target: SERVER.replace(/^http/, 'ws'), ws: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    manifest: true,
    sourcemap: false,
    target: 'es2022',
    // Low-end school PCs (CLAUDE.md §3.1): keep the initial bundle small; pages load on demand.
    chunkSizeWarningLimit: 250,
  },
});
