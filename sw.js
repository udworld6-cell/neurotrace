// NeuroTrace service worker: cache the whole app shell so it works offline.
// Bump CACHE_VERSION when any cached file changes.

const CACHE_VERSION = 'neurotrace-v2';
const APP_SHELL = [
  './',
  './index.html',
  './css/base.css',
  './css/views.css',
  './js/main.js',
  './js/ui.js',
  './js/state.js',
  './js/runtime.js',
  './js/stages-memory.js',
  './js/stages-words.js',
  './js/result.js',
  './js/planview.js',
  './js/modelview.js',
  './js/why-content.js',
  './js/model.js',
  './js/scoring.js',
  './js/plan.js',
  './js/chart.js',
  './js/selftest.js',
  './model/model.json',
  './tests/fixtures/reference.json',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigations always get the cached shell first (hash routing, single page).
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => cached || fetch(req).catch(() => caches.match('./')))
    );
    return;
  }

  // Cache first, then network (and store the fresh copy for next time).
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((resp) => {
          if (resp && resp.ok && resp.type === 'basic') {
            const copy = resp.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return resp;
        })
        .catch(() => {
          if (req.destination === 'document') return caches.match('./index.html');
          return new Response('Offline and not cached.', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
