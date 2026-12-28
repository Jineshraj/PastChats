import { createHash } from "node:crypto";

// Hash the exact static Next bootstrap blocks. No unsafe-inline script grant.
export function policyFor(html) {
  const hashes=new Set();
  for (const [,attrs,code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(attrs)) continue;
    hashes.add("'sha256-"+createHash("sha256").update(code.replace(/\r\n?/g,"\n")).digest("base64")+"'");
  }
  if (!hashes.size) throw Error("No static Next bootstrap found. Check the exported HTML before publishing.");
  return "default-src 'self'; script-src 'self' "+[...hashes].join(" ")+"; style-src 'self' 'unsafe-inline'; connect-src 'none'; worker-src 'self'; img-src 'self' blob:; media-src blob:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
}

export function rules(policy,staging=false) {
  const page={"Content-Security-Policy":policy+"; frame-ancestors 'none'","Cache-Control":"no-cache",
    ...(!staging && {"X-Robots-Tag":"noindex"})};
  const worker={"Content-Security-Policy":"default-src 'none'; connect-src 'none'","Cache-Control":"no-cache"};
  return {
    "/*":{...(staging && {"X-Robots-Tag":"noindex, nofollow, noarchive"}),
      "X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer",
      "Permissions-Policy":"camera=(), microphone=(), geolocation=()"},
    "/app":page, "/app/":page, "/app/index.html":page,
    "/app/sw.js":{"Service-Worker-Allowed":"/app","Content-Security-Policy":"default-src 'self'; connect-src 'self'","Cache-Control":"no-cache"},
    "/app/import-worker.js":worker, "/app/search-worker.js":worker, "/app/backup-worker.js":worker,
    "/app/manifest.webmanifest":{"Content-Type":"application/manifest+json","Cache-Control":"no-cache"},
    "/_next/static/*":{"Cache-Control":"public, max-age=31536000, immutable"}
  };
}
export function pagesHeaders(policy,staging=false) {
  return Object.entries(rules(policy,staging)).map(([path,headers])=>[path,...Object.entries(headers).map(([key,value])=>{
    const line="  "+key+": "+value;
    if (line.length>2000) throw Error("Cloudflare Pages header line too long.");
    return line;
  })].join("\n")).join("\n\n")+"\n";
}
