import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// On GitHub Pages the app is served from /fitness-website/. Locally it stays at
// root so `npm run dev` and the preview server work unchanged.
const base = process.env.DEPLOY_TARGET === 'gh-pages' ? '/fitness-website/' : '/'

// vercel.json lets the browser run only our own scripts (Content-Security-
// Policy). An inline one, like the theme script in index.html, runs only if its
// fingerprint is listed there, so an edit to it would be blocked on the live
// site and nowhere else. Stop the build instead, and say what to paste.
// A new outside service (a script, an API, a font) has to be added there too.
const checkInlineScripts = {
  name: 'check-inline-scripts',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      const allowed = readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')
      for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
        const hash = `'sha256-${createHash('sha256').update(code.replace(/\r\n/g, '\n')).digest('base64')}'`
        if (!allowed.includes(hash)) throw new Error(`An inline script in index.html changed. In vercel.json, replace the 'sha256-…' in script-src with ${hash}`)
      }
    },
  },
}

export default defineConfig({
  base,
  plugins: [
    checkInlineScripts,
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      pwaAssets: { config: true },
      // The icons are in globPatterns below already. Listed a second time, they
      // carry the fingerprint of the file in public/, while the build server
      // redraws them slightly differently: two fingerprints for one file, and
      // the service worker gives up without saving anything for offline use.
      includeManifestIcons: false,
      manifest: {
        name: 'Leon — Fitness Coaching & Tools',
        short_name: 'Leon',
        description: 'Free fitness calculators and a workout log, plus 1:1 coaching with Leon.',
        theme_color: '#F3F1EC',
        background_color: '#FAF9F6',
        display: 'standalone',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache static assets for offline use, but NOT index.html — pages
        // are fetched fresh from the network (see runtimeCaching) so new deploys
        // show up immediately instead of being served from a stale cache.
        globPatterns: ['**/*.{js,css,svg,png,jpg,jpeg,webp,ico,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // Disable the default precache-based navigation fallback (index.html is
        // no longer precached); the network-first rule below handles navigations.
        navigateFallback: null,
        runtimeCaching: [
          {
            // HTML navigations: network-first, so updates are instant online;
            // falls back to the cached page only when offline.
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: { cacheName: 'pages', networkTimeoutSeconds: 3 },
          },
        ],
      },
    }),
  ],
})
