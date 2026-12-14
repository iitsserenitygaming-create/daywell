/* Daywell offline support.
 * Caches the app's own files so it opens with no internet.
 * Your journal data is NOT here — it lives in IndexedDB on the device.
 * When you change any app file, bump VERSION so iPads pick up the update.
 */
const VERSION = 'daywell-v3';
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'util.js',
  'db.js',
  'lock.js',
  'ink.js',
  'calendar.js',
  'journals.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Offline-first: answer from the cache, refresh the cache in the background when online.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // Only stand in for the app's own page; any other page on the site goes to the network as normal.
  const scopePath = new URL(self.registration.scope).pathname;
  const isAppPage = url.pathname === scopePath || url.pathname === scopePath + 'index.html';
  if (req.mode === 'navigate' && !isAppPage) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    const network = fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') cache.put(key, res.clone());
        return res;
      })
      .catch(() => null);
    if (cached) {
      event.waitUntil(network);
      return cached;
    }
    const res = await network;
    return res || new Response('Daywell is offline and this file is not cached yet.', { status: 503 });
  })());
});
