// Minimal service worker so Chrome offers "Install".
// Pages and code are always checked with the site (no stale copies from Chrome's cache), so updates show straight away.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const sameSite = new URL(req.url).origin === self.location.origin;
  // Big files that never change (the text-reader engine) can come from the cache; everything else is re-checked.
  const big = /\/vendor\//.test(req.url);
  if (req.method === 'GET' && sameSite && !big) e.respondWith(fetch(req, { cache: 'no-cache' }));
  else e.respondWith(fetch(req));
});
