/*
 * Gume service worker.
 *
 * The workbench keeps its data in the browser, so once its files are stored
 * it works with no network at all. Only the optional AI drafts need a server,
 * and those requests are never intercepted here.
 *
 * The two values below are filled in by scripts/build-sw.mjs at build time.
 */
const VERSION = '__VERSION__';
const ASSETS = ['__ASSETS__'];

const CACHE = `gume-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // A page: the network first, so a new version shows up; the stored shell
  // when offline. Every route is the same single page.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('/', copy));
          }
          return response;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  // A file: the stored copy first (built files have a hash in their name and
  // never change), otherwise the network, keeping what comes back.
  event.respondWith(
    caches.match(request).then(
      (stored) =>
        stored ??
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
