// Deep Current service worker: network-first for the app shell, so updates
// actually reach users. Old versions served the cached v1 shell forever.
const CACHE = 'deep-current-v4';
const SHELL = ['/', '/index.html', '/style.css', '/app.js', '/assets/ripple-3d.webp', '/assets/icon-192.png', '/assets/icon-512.png', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/')) return; // network wins for API
  // Network first: if the network works, use the fresh file and update cache.
  // Only fall back to cache when offline.
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
    return r;
  }).catch(() => caches.match(e.request).then(hit => hit || caches.match('/index.html'))));
});
