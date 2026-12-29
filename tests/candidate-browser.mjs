// Run after build:beta. Test the staged files without contacting the beta host.
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const stage=(await readFile(".cache/staging/latest","utf8")).trim();
assert.match(stage,/^v[0-9.]+-[a-zA-Z0-9_-]+$/);
const root=".cache/staging/"+stage+"/out";
const paths=await readdir(root,{recursive:true});
assert.ok(!paths.includes("sitemap.xml"));
assert.match(await readFile(root+"/_headers","utf8"),/^\/\*\r?\n  X-Robots-Tag: noindex, nofollow, noarchive/);
assert.match(await readFile(root+"/robots.txt","utf8"),/^User-agent: \*\s+Allow: \/\s*$/);
const pages=paths.filter(path=>path.endsWith(".html"));
for(const path of pages) {
  assert.match(await readFile(root+"/"+path,"utf8"),/<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/i,path);
}
const worker=await readFile(root+"/app/sw.js","utf8");
const integrity=JSON.parse(worker.match(/const integrity = (.*);/)[1]);
const assets=JSON.parse(worker.match(/const assets = (.*);/)[1]);
assert.deepEqual(Object.keys(integrity),assets);
for(const path of assets) {
  const bytes=await readFile(root+(path==="/app/"?"/app/index.html":path));
  assert.equal("sha256-"+createHash("sha256").update(bytes).digest("base64"),integrity[path],path);
}
console.log(stage, pages.length,"noindex HTML files,",assets.length,"verified offline assets");

const port="3192";
const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],{
  env:{...process.env,PORT:port},windowsHide:true,stdio:["ignore","pipe","inherit"]
});
try {
  assert.ok(await Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>false)]));
  process.env.TEST_PAGES_ORIGIN="http://127.0.0.1:"+port;
  await import("./beta-browser.mjs");
} finally {
  server.kill();
}
