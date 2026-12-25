/**
 * MyViral v2.0.0 — Service Worker
 * V2.0.19:
 *  - Cache app shell & aset statik sahaja
 *  - JANGAN cache: API key, response AI, data connector private, POST request, atau halaman auth
 */

const CACHE_VERSION = 'myviral-shell-v2.1.1';
const APP_SHELL_FILES = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './js/schema.js',
  './js/storage.js',
  './js/viral-engine.js',
  './js/viral-search.js',
  './js/content-engine.js',
  './js/distribution.js',
  './js/ai-client.js',
  './js/vira.js',
  './js/app.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL_FILES))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('myviral-shell-') && k !== CACHE_VERSION)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Never cache non-GET requests (POST/PUT/DELETE)
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never cache cross-origin API calls (AI providers / Workers / social APIs)
  if (url.origin !== self.location.origin) return;

  // Never cache API endpoints if accidentally hosted on same origin
  if (
    url.pathname.includes('/ai/') ||
    url.pathname.includes('/content/') ||
    url.pathname.includes('/viral/') ||
    url.pathname.includes('/providers/') ||
    url.pathname.endsWith('/health')
  ) {
    return;
  }

  // Network-first for HTML navigation so updates show promptly, fallback to cached shell
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Cache-first for versioned static app shell assets
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
