const cacheName = "pastchats-shell-__VERSION__";
const assets = __FILES__;

self.addEventListener("install", event => {
  // Bypass stale HTTP cache entries for non-fingerprinted workspace workers.
  // Leave the previous shell active until every new asset is available.
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(assets.map(path=>new Request(new URL(path,location.origin),{cache:"reload"})))));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("pastchats-shell-") && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  const path = url.pathname;
  if (!assets.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(path) || fetch(event.request);
  })());
});
