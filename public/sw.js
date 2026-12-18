// Deep Current service worker: network-first for the app shell, so updates
// actually reach users. Old versions served the cached v1 shell forever.
const CACHE = 'deep-current-v15'; // composer1: multi-line auto-grow composer, draft save, one-reply-at-a-time, wake-up + retry states
const SHELL = ['/', '/index.html', '/style.css', '/app.js', '/assets/ripple-3d.webp', '/assets/icon-192.png', '/assets/icon-512.png', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/')) return; // network wins for API
  // Stale-while-revalidate for static assets so a cold/sleeping server
  // doesn't blank the shell for returning users; network-first for pages.
  if (/\.(css|js|webp|png|ico)$/.test(url.pathname)) {
    e.respondWith(caches.match(e.request).then(hit => {
      const net = fetch(e.request).then(r => { const c=r.clone(); caches.open(CACHE).then(cc=>cc.put(e.request,c)).catch(()=>{}); return r; }).catch(()=>hit);
      return hit || net;
    })); return;
  }
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
    return r;
  }).catch(() => caches.match(e.request).then(hit => hit || caches.match('/index.html'))));
});
