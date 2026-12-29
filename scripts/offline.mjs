import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pagesHeaders, policyFor } from "./headers.mjs";
import resources from "../src/site/resources.json" with { type: "json" };

// The publication routes use static text, CSS and ordinary anchors.
// Avoid hydrating a second application there. Leave the workspace intact.
const platforms=["whatsapp","telegram","messenger","instagram"];
for (const path of ["/","/guides/",...Object.keys(resources),...platforms.flatMap(p=>["/"+p+"/","/guides/"+p+"/"])]) {
  const file="out"+path+"index.html";
  const html=(await readFile(file,"utf8"))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"")
    .replace(/<link\b[^>]*\bas="script"[^>]*>/gi,"");
  if (!html.includes("<h1") || html.includes("<script") || html.includes("<div hidden id="))
    throw Error("Check static publication markup in "+file);
  await writeFile(file,html);
}

// Only precache build output. Never add user-selected files or arbitrary requests.
// A static host may not support custom headers. Restrict the exported document
// before it loads any scripts. The service worker has its own asset-only policy.
const document = await readFile("out/app/index.html", "utf8");
const policy = policyFor(document);
await writeFile("out/_headers",pagesHeaders(policy));
await writeFile("out/app/index.html", document.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${policy}"/>`));
const assets = (await readdir("out/_next/static", { recursive: true }))
  .filter(name => /\.(js|css|woff2?)$/.test(name))
  .map(name => "/_next/static/" + name.replaceAll("\\", "/"));
const files = ["/app/", "/archive.svg", "/app/manifest.webmanifest", "/app/icon-192.png", "/app/icon-512.png", "/app/import-worker.js", "/app/search-worker.js", "/app/backup-worker.js", ...assets];
const source = await readFile("scripts/service-worker.js", "utf8");
const digest = createHash("sha256").update(source);
const integrity={};
for (const path of files) {
  const bytes=await readFile("out" + (path === "/app/" ? "/app/index.html" : path));
  digest.update(bytes);
  integrity[path]="sha256-"+createHash("sha256").update(bytes).digest("base64");
}
const worker = source.replace("__VERSION__", digest.digest("hex").slice(0,16))
  .replace("__INTEGRITY__", JSON.stringify(integrity))
  .replace("__FILES__", JSON.stringify(files));
await writeFile("out/app/sw.js", worker);
