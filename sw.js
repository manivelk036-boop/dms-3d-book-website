const CACHE = 'dms-showcase-v1';
const CORE = ['/', '/posters', '/payment', '/policies', '/manifest.json', '/css/styles.css', '/css/cinema.css', '/css/book.css', '/js/book.js', '/js/payment.js', '/js/showcase.js', '/js/app.js', '/js/fx.js', '/assets/dms-logo.svg', '/assets/dms-icon-192.png'];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Leave other sites, admin pages and video range requests to the browser; never cache them.
  if (url.origin !== self.location.origin || /admin/.test(url.pathname) || event.request.headers.has('range')) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        if (response.status === 200) {
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || (event.request.mode === 'navigate' ? caches.match('/') : Response.error())))
  );
});
