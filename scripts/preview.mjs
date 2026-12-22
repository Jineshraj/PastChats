import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";

const root = resolve("out");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".xml": "application/xml", ".txt": "text/plain" };
const benchmark = process.argv.includes("--zip-benchmark");
const port = benchmark ? 3118 : Number(process.env.PORT || 3000);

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
    if (pathname === "/app/" || pathname === "/app/index.html") {
      res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'none'; worker-src 'self'; img-src 'self' blob:; media-src blob:; frame-src 'none'");
    }
    if (pathname.endsWith("/sw.js")) {
      res.setHeader("Content-Security-Policy", "default-src 'self'; connect-src 'self'");
      res.setHeader("Cache-Control", "no-cache");
    }
    if (["/app/import-worker.js","/app/search-worker.js","/app/backup-worker.js"].includes(pathname)) {
      res.setHeader("Content-Security-Policy", "default-src 'none'; connect-src 'none'");
    }
    const file = await readFile(path);
    res.writeHead(200, { "Content-Type": types[extname(path)] || "application/octet-stream" }).end(file);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, "127.0.0.1", () => console.log("PastChats at http://127.0.0.1:" + port));
