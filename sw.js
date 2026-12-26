// Service worker: every refresh loads the latest version of every game.
//
// GitHub Pages tells browsers to reuse files for 10 minutes, so after an update a device could run old
// files. This worker asks the server about every file on every load. Unchanged files are not downloaded
// again, so it stays fast. A copy is kept only for when there is no connection.
// Registered by shared/update.js. It must stay in this top folder to cover all games. Needs https or localhost.

const CACHE = 'family-arcade-offline';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  // Only our own files. The MQTT library and the game messages are left alone.
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(load(req.url));
});

async function load(url) {
  const cache = await caches.open(CACHE);
  try {
    const net = await fetch(url, { cache: 'no-cache' }); // "no-cache" = always check with the server
    // Remove the "keep for 10 minutes" rule, or the browser may reuse the file without asking us.
    const headers = new Headers(net.headers);
    headers.set('Cache-Control', 'no-cache');
    const res = new Response(net.body, { status: net.status, statusText: net.statusText, headers });
    if (res.ok) cache.put(url, res.clone()).catch(() => {}); // e.g. storage is full
    return res;
  } catch (err) {
    const saved = await cache.match(url);
    if (saved) return saved;
    throw err;
  }
}
