import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { pagesHeaders, policyFor } from "./headers.mjs";

// Local packaging only. Keep each staging artifact isolated from production,
// previous builds, fixtures, project sources and credentials.
const {version}=JSON.parse(await readFile("package.json","utf8"));
await mkdir(".cache/staging",{recursive:true});
const dir=await mkdtemp(".cache/staging/v"+version+"-");
const output=dir+"/out";
await cp("out",output,{recursive:true,filter:src=>basename(src)!=="sitemap.xml"});
const policy=policyFor(await readFile(output+"/app/index.html","utf8"));
await writeFile(output+"/_headers",pagesHeaders(policy,true));
await writeFile(output+"/robots.txt","User-agent: *\nDisallow: /\n");
await cp("wrangler.staging.toml",dir+"/wrangler.toml");
await writeFile(".cache/staging/latest",basename(dir));
console.log("Local staging package:",dir);
console.log("No upload performed. Protect preview URLs with Cloudflare Access before any deployment.");
