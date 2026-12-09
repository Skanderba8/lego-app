import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      workbox: {
        // catalog.json is precached, so a new deploy (new catalog) updates it and it works offline
        globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
        globIgnores: ['catalog-extra.json'], // export-only, fetched on demand
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.hostname === 'cdn.rebrickable.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'part-images',
              expiration: { maxEntries: 5000, maxAgeSeconds: 60 * 60 * 24 * 180 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      manifest: {
        name: 'Bucket: LEGO parts inventory',
        short_name: 'Bucket',
        description: 'Log and find every loose LEGO part you own.',
        theme_color: '#ECEBE8',
        background_color: '#ECEBE8',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
