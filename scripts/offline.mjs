import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Only precache build output. Never add user-selected files or arbitrary requests.
// A static host may not support custom headers. Restrict the exported document
// before it loads any scripts. The service worker has its own asset-only policy.
const document = await readFile("out/app/index.html", "utf8");
const policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; worker-src 'self'; img-src 'self' blob:; media-src blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
await writeFile("out/app/index.html", document.replace("<head>", `<head><meta http-equiv="Content-Security-Policy" content="${policy}"/>`));
const assets = (await readdir("out/_next/static", { recursive: true }))
  .filter(name => /\.(js|css|woff2?)$/.test(name))
  .map(name => "/_next/static/" + name.replaceAll("\\", "/"));
const files = ["/app/", "/archive.svg", "/app/manifest.webmanifest", "/app/icon-192.png", "/app/icon-512.png", "/app/import-worker.js", "/app/search-worker.js", "/app/backup-worker.js", ...assets];
const source = await readFile("scripts/service-worker.js", "utf8");
const digest = createHash("sha256").update(source);
for (const path of files) digest.update(await readFile("out" + (path === "/app/" ? "/app/index.html" : path)));
const worker = source.replace("__VERSION__", digest.digest("hex").slice(0,16))
  .replace("__FILES__", JSON.stringify(files));
await writeFile("out/app/sw.js", worker);
