import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'SplitMate',
        short_name: 'SplitMate',
        description: 'Split expenses. Not friendships.',
        theme_color: '#a14d3a',
        background_color: '#faf9f7',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png?icon-v=2', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png?icon-v=2', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable.png?icon-v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Android Chrome refreshes installed icons when their manifest URLs change.
        // Keep versioned icon requests available from the precache, including offline.
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^icon-v$/],
        importScripts: ['/push-notifications.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallbackDenylist: [/^\/auth\/callback(?:\/|$)/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
