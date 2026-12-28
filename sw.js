// Update VERSION with every release; do not delete or rename the IndexedDB database.
const VERSION = '2.3.1';
const PREFIX = 'mini-expense-shell:' + self.registration.scope + ':';
const CACHE = PREFIX + VERSION;
const SHELL = ['./', './index.html', './styles.css', './app.js', './cloud-sync.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(path => new Request(new URL(path, self.registration.scope), {cache:'reload'})));
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => { if(event.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (event.request.mode === 'navigate') {
      return await cache.match(new URL('./index.html', self.registration.scope)) || fetch(event.request);
    }
    const cached = await cache.match(event.request, {ignoreSearch:false});
    return cached || fetch(event.request);
  })());
});
