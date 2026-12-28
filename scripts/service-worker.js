const cacheName = "pastchats-shell-__VERSION__";
const assets = __FILES__;

// The existing /app/ registration owns the cache. The shorter scope only
// canonicalizes offline bookmarks that would normally need a server redirect.
if (self.registration?.scope === location.origin + "/app") {
  self.addEventListener("fetch", event => redirectWorkspace(event, "/app"));
} else {
  self.addEventListener("install", install);
  self.addEventListener("activate", activate);
  self.addEventListener("fetch", serve);
  self.addEventListener("message", checkShell);
}

function redirectWorkspace(event, path) {
  const url = new URL(event.request.url);
  if (event.request.method === "GET" && event.request.mode === "navigate" &&
      url.origin === location.origin && url.pathname === path) {
    event.respondWith(Response.redirect(location.origin + "/app/", 302));
  }
}

function checkShell(event) {
  const port = event.ports[0];
  if (event.data !== "check-shell" || !port) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      const keys = new Set((await cache.keys()).map(request => request.url));
      port.postMessage(assets.every(path => keys.has(location.origin + path)));
    } catch { port.postMessage(false); }
  })());
}

function install(event) {
  // Bypass stale HTTP cache entries for non-fingerprinted workspace workers.
  // Leave the previous shell active until every new asset is available.
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(assets.map(path=>new Request(new URL(path,location.origin),{cache:"reload"})))));
}

function activate(event) {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("pastchats-shell-") && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
}

function serve(event) {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  const path = url.pathname;
  if (path === "/app/index.html") return redirectWorkspace(event, path);
  if (!assets.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(path) || fetch(event.request);
  })());
}
