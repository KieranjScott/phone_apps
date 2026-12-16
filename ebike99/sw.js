// E-bike 99 service worker. Its scope is this folder only, so it doesn't touch the other phone apps.
// 1. Lets Chrome offer "Install", so E-bike 99 gets its own home screen icon and appears in Android's share menu.
// 2. Catches a file shared to the app (Android sends it to ./share), keeps it on the phone in this app's own cache,
//    then opens the page, which reads it from there. Nothing is sent anywhere.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method === 'POST' && url.pathname.endsWith('/share')) {
    e.respondWith((async () => {
      try {
        const form = await req.formData();
        const files = form.getAll('file').filter(f => f && typeof f === 'object' && 'size' in f);
        const cache = await caches.open('ebike99-shared');
        if (files.length) {
          const f = files[0];
          await cache.put('./shared-file', new Response(f, { headers: {
            'Content-Type': 'text/plain',
            'X-File-Name': encodeURIComponent(f.name || 'shared file')
          } }));
        } else {
          // Some apps share the GPX as text instead of a file.
          const txt = String(form.get('text') || '');
          await cache.put('./shared-file', new Response(txt, { headers: {
            'Content-Type': 'text/plain', 'X-File-Name': encodeURIComponent(String(form.get('title') || 'shared text'))
          } }));
        }
      } catch (err) { /* the page will say nothing arrived */ }
      return Response.redirect('./?shared=1', 303);
    })());
    return;
  }
  // Everything else: always re-checked with the site, so updates show straight away.
  if (req.method === 'GET' && url.origin === self.location.origin) e.respondWith(fetch(req, { cache: 'no-cache' }));
});
