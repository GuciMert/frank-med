import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.svg', 'medications/*.svg', 'push-handler.js'],
      manifest: {
        name: 'FrankMed',
        short_name: 'FrankMed',
        description: 'Reminds you when to take your medicines and lets your family know you are OK.',
        theme_color: '#3B82F6',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        // Only SVG icons exist in public/icons. Add PNGs (192/512) for older
        // Android/iOS home-screen support; see public/icons/README.md.
        icons: [
          {
            src: '/icons/pill-192.svg',
            sizes: 'any',
            type: 'image/svg+xml',
          },
          {
            src: '/icons/pill-512.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Adds push + notification-click handling to the generated service worker
        importScripts: ['/push-handler.js'],
        // Never serve the API from the offline cache: stale medication data is worse than none
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
