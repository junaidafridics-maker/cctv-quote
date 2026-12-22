// CCTV Quotation service worker (GitHub Pages version).
// Your data is stored on the phone (IndexedDB), so the service worker only
// caches the app files. Bump CACHE_VERSION whenever you upload new app files.

const CACHE_VERSION = 'cctvq-app-v2';
const CDN_CACHE = 'cctvq-cdn-v2';

const APP_FILES = [
  './',
  './index.html',
  './offline.html',
  './manifest.json',
  './assets/css/app.css',
  './assets/js/app.js',
  './assets/js/db.js',
  './assets/js/money.js',
  './assets/js/seed.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('cctvq-') && ![CACHE_VERSION, CDN_CACHE].includes(k))
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Our own files: network first (so updates show), cache when offline
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) caches.open(CACHE_VERSION).then((c) => c.put(req, res.clone()));
        return res;
      }).catch(() => caches.match(req).then((c) => c || caches.match('./offline.html')))
    );
    return;
  }

  // CDN files (Bootstrap, icons, PDF tool): cache after first download
  event.respondWith(
    caches.open(CDN_CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      const network = fetch(req).then((res) => {
        if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
