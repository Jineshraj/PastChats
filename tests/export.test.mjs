import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { pagesHeaders, policyFor } from "../scripts/headers.mjs";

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
test("staging keeps the workspace policy and excludes every page from indexing", {skip:!built},async()=>{
  const policy=policyFor(await readFile("out/app/index.html","utf8"));
  const headers=pagesHeaders(policy,true);
  assert.match(headers,/^\/\*\n  X-Robots-Tag: noindex, nofollow, noarchive/);
  assert.equal(headers.match(/X-Robots-Tag:/g)?.length,1);
  assert.ok(headers.includes(policy+"; frame-ancestors 'none'"));
  assert.doesNotMatch(pagesHeaders(policy),/noarchive/);
  const home=await readFile("out/index.html","utf8");
  assert.match(home,/Backups are unencrypted/);
  assert.match(home,/including your IP address/);
  assert.doesNotMatch(home,/Your conversations stay on this device/);
});
test("public pages have distinct titles, canonical URLs and sitemap entries", {skip: !built}, async () => {
  const sitemap = await readFile("out/sitemap.xml","utf8");
  const paths = ["/","/guides/","/privacy/","/terms/","/compatibility/","/support/","/releases/",...["whatsapp","telegram","messenger","instagram"].flatMap(id => ["/"+id+"/","/guides/"+id+"/"])];
  const manifest=JSON.parse(await readFile("out/app/manifest.webmanifest","utf8"));
  for(const name of ["WhatsApp","Telegram","Messenger","Instagram"]) {
    assert.ok(manifest.description.includes(name));
    const guide=await readFile("out/guides/"+name.toLowerCase()+"/index.html","utf8");
    assert.ok(guide.includes(name==="WhatsApp"?"UTF-8 TXT":name==="Telegram"?"result.json":"message_1.json"));
    assert.match(guide,/32 MiB/);
    assert.match(guide,/1 GiB/);
    assert.ok(guide.includes("/app/#"+name.toLowerCase()));
  }
  const titles = new Set();
  const descriptions=new Set();
  const robots=await readFile("out/robots.txt","utf8");
  assert.equal((sitemap.match(/<loc>/g)??[]).length,paths.length);
  for (const path of paths) {
    const html = await readFile("out"+path+"index.html","utf8");
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)[1];
    assert.equal(new URL(canonical).pathname,path);
    assert.ok(robots.includes("Sitemap: "+new URL("/sitemap.xml",canonical).href));
    assert.ok(html.includes('property="og:url" content="'+canonical+'"'));
    assert.equal((html.match(/<h1\b/g)??[]).length,1);
    assert.doesNotMatch(html,/<script\b|as="script"|<div hidden id=/);
    assert.ok(html.includes('href="/app/"') || (path.startsWith("/guides/") && html.includes('href="/app/#'+path.split("/")[2]+'"')));
    for(const [,href] of html.matchAll(/<a\b[^>]*href="(\/[^"]*)"/g)){
      const local=new URL(href,canonical);
      assert.ok(existsSync("out"+local.pathname+"index.html"),href);
    }
    assert.ok(sitemap.includes("<loc>"+canonical+"</loc>"));
    assert.match(html,/name="description"/);
    titles.add(html.match(/<title>(.+?)<\/title>/)[1]);
    descriptions.add(html.match(/name="description" content="([^"]+)"/)[1]);
  }
  assert.equal(titles.size,paths.length);
  assert.equal(descriptions.size,paths.length);
  assert.doesNotMatch(sitemap,/\/app\//);
});

test("Pages protects the workspace, limits bootstrap scripts and ships installable assets", {skip:!built},async()=>{
  const html=await readFile("out/app/index.html","utf8");
  const headers=await readFile("out/_headers","utf8");
  const policy=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.ok(headers.includes(policy+"; frame-ancestors 'none'"));
  assert.doesNotMatch(policy,/script-src[^;]*unsafe-/);
  for(const [,attrs,code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if(attrs.includes('src=')) continue;
    const digest=createHash("sha256").update(code.replace(/\r\n?/g,"\n")).digest("base64");
    assert.ok(policy.includes("'sha256-"+digest+"'"));
  }
  for(const name of ["import","backup","search"])
    assert.ok(headers.includes("/app/"+name+"-worker.js\n  Content-Security-Policy: default-src 'none'; connect-src 'none'"));
  assert.match(headers,/\/app\/sw\.js\n  Service-Worker-Allowed: \/app\n.*connect-src 'self'\n  Cache-Control: no-cache/);
  const manifest=JSON.parse(await readFile("out/app/manifest.webmanifest","utf8"));
  for(const key of ["scope","start_url","id"]) assert.equal(manifest[key],"/app/");
  assert.equal(manifest.display,"standalone");
  for(const size of [192,512]) {
    const icon=manifest.icons.find(i=>i.sizes===size+"x"+size);
    const png=await readFile("out"+icon.src);
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
  }
});

test("workspace is noindex and service worker precaches only local files", {skip: !built}, async () => {
  const html = await readFile("out/app/index.html","utf8");
  assert.match(html,/noindex/);
  assert.doesNotMatch(html,/<script[^>]+src="(?:https?:)?\/\//);
  assert.match(html, /http-equiv="Content-Security-Policy"[^>]+connect-src 'none'/);
  const worker = await readFile("out/app/sw.js","utf8");
  const events = {};
  const files = new Map();
  const cache = { addAll: async requests => {
    for (const request of requests) {
      assert.equal(request.cache,"reload");
      const path=new URL(request.url).pathname;
      assert.match(path, /^\/(app\/|archive\.svg|_next\/static\/)/);
      files.set(path, await readFile("out"+(path === "/app/" ? "/app/index.html" : path)));
    }
  }, match: path => files.get(path) };
  const origin = "https://example.test";
  vm.runInNewContext(worker, { location:{origin}, URL, Request, caches:{open:async()=>cache}, self:{addEventListener:(k,v)=>events[k]=v} });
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
