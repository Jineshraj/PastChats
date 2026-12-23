import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { rules, policyFor } from "./headers.mjs";

const staging=process.argv.includes("--staging");
const stage=staging ? (await readFile(".cache/staging/latest","utf8")).trim() : "";
if (staging && !/^v[0-9.]+-[a-zA-Z0-9_-]+$/.test(stage)) throw Error("Invalid staging build name.");
const root = resolve(staging ? ".cache/staging/"+stage+"/out" : "out");
const headers=rules(policyFor(await readFile(resolve(root,"app/index.html"),"utf8")),staging);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".xml": "application/xml", ".txt": "text/plain" };
const benchmark = process.argv.includes("--zip-benchmark");
const port = benchmark ? 3118 : Number(process.env.PORT || (staging?3170:3000));

createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://localhost");
    // Isolated loopback fixture runner. Never included in the static export.
    if (benchmark) {
      res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
      res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
      if (pathname === "/benchmark") {
        const html = await readFile("tests/zip-benchmark.html");
        return res.writeHead(200, { "Content-Type": types[".html"] }).end(html);
      }
      if (["/large.zip", "/Family.zip", "/Android.zip"].includes(pathname)) {
        const path = "tests/fixtures" + pathname;
        const info = await stat(path);
        res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": info.size });
        return createReadStream(path).on("error", () => res.destroy()).pipe(res);
      }
    }
    let path = resolve(root, "." + decodeURIComponent(pathname));
    if (path !== root && !path.startsWith(root + sep)) throw Error();
    if ((await stat(path)).isDirectory()) {
      if (!pathname.endsWith("/")) return res.writeHead(308, { Location: pathname + "/" }).end();
      path = resolve(path, "index.html");
    }
    if (path===resolve(root,"_headers")) throw Error();
    const file = await readFile(path);
    const scoped=pathname.startsWith("/_next/static/")?headers["/_next/static/*"]:headers[pathname];
    res.writeHead(200, { "Content-Type": types[extname(path)] || "application/octet-stream",
      ...headers["/*"],...scoped }).end(file);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log("PastChats at http://127.0.0.1:" + port));
