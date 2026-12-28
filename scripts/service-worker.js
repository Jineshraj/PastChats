const cacheName = "pastchats-shell-__VERSION__";
const assets = __FILES__;
const integrity = __INTEGRITY__;
let repair;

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

async function missingAssets(cache) {
  const keys=new Set((await cache.keys()).map(request=>request.url));
  return assets.filter(path=>!keys.has(location.origin+path));
}

async function repairShell(cache,missing) {
  // Refill only this version's allowlist. Refuse redirects, error pages
  // and assets from a newer deploy while an older tab is still open.
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try {
    await cache.addAll(missing.map(path=>new Request(new URL(path,location.origin),{
      cache:"reload",redirect:"error",integrity:integrity[path],signal:controller.signal
    })));
    return !(await missingAssets(cache)).length;
  } finally { clearTimeout(timer); }
}

function checkShell(event) {
  const port = event.ports[0];
  if (!port || !["check-shell","repair-shell"].includes(event.data)) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      const missing=await missingAssets(cache);
      if (!missing.length) return port.postMessage(true);
      if (event.data==="check-shell") return port.postMessage(false);
      port.postMessage("repairing");
      repair ??= repairShell(cache,missing).finally(()=>{repair=undefined;});
      port.postMessage(await repair);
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
