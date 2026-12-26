const storeName = 'zentra-bh-static-v3';
const files = [
  '/',
  '/icons.js',
  '/app.css',
  '/brand.svg',
  '/manrope.woff2',
  '/leaflet.css',
  '/leaflet.js',
  '/gl.js',
  '/worker.js',
  '/gl.css',
  '/adapter.js',
  '/travel.js',
  '/planner.js',
  '/basemap.js',
  '/app.js',
  '/dados/linhas.json',
  '/dados/pontos.json',
  '/icon-192.png',
  '/manifest.webmanifest',
];
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(storeName)
      .then((cache) => cache.addAll(files))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('zentra-bh-static-') && k !== storeName)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (
    e.request.method !== 'GET' ||
    u.origin !== self.location.origin ||
    (!files.includes(u.pathname) && !u.pathname.startsWith('/dados/'))
  )
    return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(storeName);
      try {
        const r = await fetch(e.request);
        if (r.ok && r.type === 'basic') await cache.put(u.pathname, r.clone()).catch(() => {});
        return r;
      } catch {
        const fallback = await cache.match(u.pathname);
        return fallback || Response.error();
      }
    })(),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients
      .matchAll({ type: 'window' })
      .then((wins) => (wins[0] ? wins[0].focus() : self.clients.openWindow('/'))),
  );
});
