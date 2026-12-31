/* Daywell offline support.
 * Keeps a copy of the app's own files so it opens with no internet.
 * Your journal data is NOT here — it lives in IndexedDB on the device.
 *
 * Online:  always fetch the newest app files (and refresh the offline copy).
 * Offline (or the network is too slow): use the saved copy.
 * When you change any app file, bump VERSION (and APP_VERSION in app.js).
 */
const VERSION = 'daywell-v17';
const NETWORK_TIMEOUT_MS = 3000;
const ASSETS = [
  './',
  'index.html',
  'theme.js',
  'styles.css',
  'theme.css',
  'vision.css',
  'books.css',
  'trips.css',
  'stickers.css',
  'util.js',
  'art.js',
  'db.js',
  'lock.js',
  'ink.js',
  'write.js',
  'calendar.js',
  'journals.js',
  'goals.js',
  'routines.js',
  'wins.js',
  'form.js',
  'intake.js',
  'meals.js',
  'recipes.js',
  'groceries.js',
  'fitness.js',
  'mood.js',
  'vision.js',
  'visionedit.js',
  'visionreal.js',
  'books.js',
  'trips.js',
  'stickers.js',
  'home.js',
  'braindump.js',
  'quickadd.js',
  'settings.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      // cache: 'reload' skips the browser's own HTTP cache, so we never save a stale file.
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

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
    const key = req.mode === 'navigate' ? 'index.html' : url.pathname.slice(scopePath.length) || 'index.html';

    // Network first, so updates show up right away when you're online.
    const fresh = fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          event.waitUntil(cache.put(key, copy));
        }
        return res;
      });
    const res = await withTimeout(fresh, NETWORK_TIMEOUT_MS);
    if (res && res.ok) return res;

    // Offline, slow, or an error: use the saved copy.
    const cached = await cache.match(key, { ignoreSearch: true });
    if (cached) return cached;
    const late = await fresh.catch(() => null); // nothing saved yet: wait for the network after all
    return late || new Response('Daywell is offline and this file is not saved yet.', { status: 503 });
  })());
});
