/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * En GitHub Pages el sitio vive en /<repo>/. El workflow pasa VITE_BASE con
 * la ruta que devuelve actions/configure-pages; en local se usa "/".
 */
const base = process.env.VITE_BASE ?? '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // se registra en src/pwa.ts
      manifestFilename: 'manifest.json',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Kawsay',
        short_name: 'Kawsay',
        description: 'Nutrición y composición corporal 100 % en tu teléfono: gratis, abierta y sin cuentas.',
        lang: 'es',
        dir: 'ltr',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0B0F14',
        theme_color: '#0B0F14',
        categories: ['health', 'fitness', 'food'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // La versión nueva toma el control en cuanto se instala (si no, en
        // iPhone podía quedarse en espera indefinidamente).
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // La app (JS, CSS, HTML, iconos) queda precacheada y funciona offline.
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        // Los modelos y el runtime WASM son grandes: se cachean al primer uso, no al instalar.
        globIgnores: ['mediapipe/**', 'models/**'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/mediapipe/wasm/'),
            handler: 'CacheFirst',
            options: { cacheName: 'mediapipe-wasm', expiration: { maxEntries: 10 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/models/') && /\.(tflite|task)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'ml-models', expiration: { maxEntries: 6 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // El manifiesto de modelos puede cambiar en cada despliegue.
            urlPattern: ({ url }) => url.pathname.endsWith('/models/manifest.json'),
            handler: 'NetworkFirst',
            options: { cacheName: 'ml-manifest', networkTimeoutSeconds: 3 },
          },
        ],
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
  },
});
