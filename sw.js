// Minimal service worker so Chrome offers "Install".
// Pages and code are always fetched fresh from GitHub's servers (no stale copies from Chrome or GitHub's delivery
// network), so an update can be loaded the moment the update bar shows.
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
  // Big files that never change (the text-reader engine) can come from the cache; everything else is fetched fresh.
  const big = /\/vendor\//.test(req.url) && !/ocr-worker\.js/.test(req.url);   // the small OCR starter script is fetched fresh
  if (req.method === 'GET' && sameSite && !big) e.respondWith(fresh(req));
  else e.respondWith(fetch(req));
});

// Fetch a page or code file straight from GitHub's own servers, never an older copy. GitHub Pages' delivery network
// keeps copies for up to 10 minutes after a change, so the update bar could show before the new files were served.
// A one-off "?fresh=..." on the address makes it a new address to the network, so it always fetches the current file;
// GitHub ignores it, and the page's own address doesn't change. If that fails (e.g. offline), the normal fetch is used.
async function fresh(req) {
  try {
    const u = new URL(req.url); u.searchParams.set('fresh', Date.now().toString(36));
    const r = await fetch(u.href, { cache: 'no-store', credentials: 'same-origin' });
    if (r.redirected) {   // e.g. a folder address without its "/": send the page to the real address
      const to = new URL(r.url); to.searchParams.delete('fresh');
      return Response.redirect(to.href, 302);
    }
    if (r.ok || r.status === 404) return r;
  } catch (err) {}
  return fetch(req, { cache: 'no-cache' });
}
