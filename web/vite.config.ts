import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),
    // Makes the app installable and stores everything it needs on the device,
    // so it opens and runs code with no connection at all.
    VitePWA({
      registerType: 'autoUpdate',
      // Registered from main.tsx (virtual:pwa-register) so a new version takes over and reloads.
      injectRegister: false,
      includeAssets: ['icons/apple-touch-icon.png', 'icons/icon.svg'],
      manifest: {
        name: 'leetlocal',
        short_name: 'leetlocal',
        description: 'Practise the NeetCode 150 offline, with hints from your Mac.',
        display: 'standalone',
        start_url: '/',
        background_color: '#f5f6f3',
        theme_color: '#2f7a4f',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // A new version takes over as soon as it's downloaded, and the open page reloads into it.
        skipWaiting: true,
        clientsClaim: true,
        // Pyodide (Python) is large; it must be stored too, or code can't run offline.
        globPatterns: ['**/*.{js,mjs,css,html,woff2,wasm,zip,json,png,svg}'],
        maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
        // Sync and hints always go to the Mac; never answer them from storage.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  // Pyodide loads its own files from /pyodide/; Vite must not try to pre-bundle it.
  optimizeDeps: { exclude: ['pyodide'] },
  worker: { format: 'es' },
  server: {
    // During development the Python server handles /api; Vite serves the app.
    proxy: { '/api': 'http://localhost:8000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test/setup.ts'],
  },
});
