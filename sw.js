// Minimal service worker so Chrome offers "Install".
// Pages and code are always checked with the site (no stale copies from Chrome's cache), so updates show straight away.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  // A ride file shared to Phone Apps from another app (e.g. GPS Logger) goes to E-bike 99: kept in this site's own cache
  // on the phone, then E-bike 99 opens and reads it. Nothing is sent anywhere.
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/ebike99/share')) {
    e.respondWith((async () => {
      try {
        const form = await req.formData();
        const f = form.getAll('file').find(x => x && typeof x === 'object' && 'size' in x);
        const body = f || String(form.get('text') || '');
        const name = f ? (f.name || 'shared file') : String(form.get('title') || 'shared text');
        const cache = await caches.open('ebike99-shared');
        await cache.put(new URL('ebike99/shared-file', self.registration.scope).href,
          new Response(body, { headers: { 'Content-Type': 'text/plain', 'X-File-Name': encodeURIComponent(name) } }));
      } catch (err) { /* E-bike 99 will say nothing arrived */ }
      return Response.redirect(new URL('ebike99/?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  const sameSite = new URL(req.url).origin === self.location.origin;
  // Big files that never change (the text-reader engine) can come from the cache; everything else is re-checked.
  const big = /\/vendor\//.test(req.url);
  if (req.method === 'GET' && sameSite && !big) e.respondWith(fetch(req, { cache: 'no-cache' }));
  else e.respondWith(fetch(req));
});
