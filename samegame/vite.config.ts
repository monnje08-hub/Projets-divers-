import { createHash } from 'node:crypto';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function collectDistFiles(dir: string, root: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectDistFiles(full, root));
    } else {
      const rel = relative(root, full).replace(/\\/g, '/');
      if (rel !== 'sw.js') {
        results.push(`./${rel}`);
      }
    }
  }
  return results;
}

/**
 * Generates an atomic offline-first Service Worker (`dist/sw.js`) precaching
 * every emitted bundle asset so the iOS/Android PWA runs 100% offline.
 */
function offlinePwaServiceWorkerPlugin(): Plugin {
  return {
    name: 'samegame-offline-sw',
    apply: 'build',
    closeBundle() {
      const distDir = join(process.cwd(), 'dist');
      const files = ['./', ...collectDistFiles(distDir, distDir)].sort();
      const versionHash = createHash('sha256')
        .update(files.join('|'))
        .digest('hex')
        .slice(0, 10);
      const cacheName = `samegame-offline-${versionHash}`;

      const swSource = `/* SameGame Offline Service Worker (${cacheName}) */
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_URLS = ${JSON.stringify(files, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('samegame-offline-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && !/\\.[a-z0-9]+$/i.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone));
          }
          return response;
        })
        .catch(() =>
          caches.match('./index.html').then((cached) => cached || caches.match('./'))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      });
    })
  );
});
`;
      writeFileSync(join(distDir, 'sw.js'), swSource, 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), offlinePwaServiceWorkerPlugin()],
});
