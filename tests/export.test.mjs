import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const prototype = "folio_private_chat_archive_manager.html";
test("reference HTML is excluded from the build and unchanged when present locally", async () => {
  assert.equal(existsSync("out/" + prototype), false);
  assert.equal(existsSync("public/" + prototype), false);
  assert.equal((await readFile(".gitignore","utf8")).split(/\r?\n/).includes("/" + prototype), true);
  if (!existsSync(prototype)) return;
  const file = await readFile(prototype);
  assert.equal(createHash("sha256").update(file).digest("hex"), "41819bbdb3b13732f20961885ea7c5d3ff16970d3012fbefc5a9b1731899de63");
});

const built = existsSync("out/app/sw.js");
test("public pages have distinct titles, canonical URLs and sitemap entries", {skip: !built}, async () => {
  const sitemap = await readFile("out/sitemap.xml","utf8");
  const paths = ["/","/guides/",...["whatsapp","telegram","messenger"].flatMap(id => ["/"+id+"/","/guides/"+id+"/"])];
  const titles = new Set();
  for (const path of paths) {
    const html = await readFile("out"+path+"index.html","utf8");
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)[1];
    assert.equal(new URL(canonical).pathname,path);
    assert.ok(sitemap.includes("<loc>"+canonical+"</loc>"));
    assert.match(html,/name="description"/);
    titles.add(html.match(/<title>(.+?)<\/title>/)[1]);
  }
  assert.equal(titles.size,paths.length);
  assert.doesNotMatch(sitemap,/\/app\//);
});

test("workspace is noindex and service worker precaches only local files", {skip: !built}, async () => {
  const html = await readFile("out/app/index.html","utf8");
  assert.match(html,/noindex/);
  assert.doesNotMatch(html,/<script[^>]+src="(?:https?:)?\/\//);
  assert.match(html, /http-equiv="Content-Security-Policy"[^>]+connect-src 'none'/);
  const worker = await readFile("out/app/sw.js","utf8");
  const events = {};
  const files = new Map();
  const cache = { addAll: async paths => {
    for (const path of paths) {
      assert.match(path, /^\/(app\/|archive\.svg|_next\/static\/)/);
      files.set(path, await readFile("out"+(path === "/app/" ? "/app/index.html" : path)));
    }
  }, match: path => files.get(path) };
  const origin = "https://example.test";
  vm.runInNewContext(worker, { location:{origin}, URL, caches:{open:async()=>cache}, self:{addEventListener:(k,v)=>events[k]=v} });
  let pending;
  events.install({waitUntil:p=>pending=p});
  await pending;
  assert.ok(files.has("/app/import-worker.js"));
  assert.ok(files.has("/app/search-worker.js"));
  assert.ok(files.has("/app/backup-worker.js"));
  assert.doesNotMatch(files.get("/app/backup-worker.js").toString(), /\b(?:importScripts|fetch|sendBeacon|XMLHttpRequest|WebSocket)\s*\(/);
  assert.doesNotMatch(files.get("/app/search-worker.js").toString(), /\b(?:importScripts|fetch|sendBeacon|XMLHttpRequest|WebSocket)\s*\(/);
  assert.doesNotMatch(files.get("/app/import-worker.js").toString(), /\b(?:importScripts|fetch|sendBeacon|XMLHttpRequest|WebSocket)\s*\(/);
  for (const url of [origin + "/app/chat.txt", "https://external.invalid/example"]) {
    events.fetch({ request:{url,method:"GET"}, respondWith:()=>assert.fail("Unexpected application cache entry") });
  }
  for (const path of ["/app/", ...Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g),m=>m[1])]) {
    events.fetch({ request:{url:origin+path,method:"GET"}, respondWith:p=>pending=p });
    assert.ok((await pending).length);
  }
});
