import { cp, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { pagesHeaders, policyFor } from "./headers.mjs";

// Local packaging only. Keep each staging artifact isolated from production,
// previous builds, fixtures, project sources and credentials.
const {version}=JSON.parse(await readFile("package.json","utf8"));
const unlisted=process.argv.includes("--unlisted");
await mkdir(".cache/staging",{recursive:true});
const dir=await mkdtemp(".cache/staging/v"+version+"-");
const output=dir+"/out";
await cp("out",output,{recursive:true,filter:src=>basename(src)!=="sitemap.xml"});
const policy=policyFor(await readFile(output+"/app/index.html","utf8"));
await writeFile(output+"/_headers",pagesHeaders(policy,true));
if (unlisted) {
  // Crawlers must be able to read the noindex headers. Do not advertise a sitemap.
  await writeFile(output+"/robots.txt","User-agent: *\nAllow: /\n");
  for (const name of await readdir(output,{recursive:true})) {
    if (!name.endsWith(".html")) continue;
    const file=output+"/"+name;
    const html=await readFile(file,"utf8");
    if (/<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/i.test(html)) continue;
    if (name.replaceAll("\\","/")==="app/index.html" || !html.includes("<head>"))
      throw Error("Unexpected beta HTML. Check indexing and offline cache rules for "+file);
    const clean=html.replace(/<meta\b[^>]*name="robots"[^>]*>/gi,"");
    await writeFile(file,clean.replace("<head>",'<head><meta name="robots" content="noindex, nofollow, noarchive"/>'));
  }
} else {
  await writeFile(output+"/robots.txt","User-agent: *\nDisallow: /\n");
  await cp("wrangler.staging.toml",dir+"/wrangler.toml");
}
await writeFile(".cache/staging/latest",basename(dir));
console.log("Local staging package:",dir);
console.log(unlisted ? "Unlisted public beta prepared. Upload only this package's out directory." :
  "No upload performed. Protect preview URLs with Cloudflare Access before any deployment.");
