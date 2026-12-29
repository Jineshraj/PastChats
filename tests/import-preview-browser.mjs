// Local staged build and synthetic data only. Run after npm run build:beta.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { BlobReader, BlobWriter, ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

async function lineup() {
  const writer=new ZipWriter(new BlobWriter(),{useWebWorkers:false,level:0});
  const lines=["31/12/2025, 22:13 - Synthetic encryption notice","02/08/2025, 22:41 - Group created"];
  for(let i=0;i<7372;i++) {
    const date=i===7371?"24/12/2026":"01/01/2026";
    const text=i<1052?"<attached: sample-"+i+".pdf>":"⚽ Team lineup";
    lines.push(date+", 14:10 - Player "+(i%6)+": "+text);
    for(let j=0;j<(i<158?6:5);j++) lines.push("ടീം "+j+" 🌻");
  }
  for(let i=0;i<16;i++) lines.push("24/12/2026, 15:30 - System notice");
  await writer.add("Synthetic group.txt",new BlobReader(new Blob([lines.join("\n")])));
  const data=new BlobReader(new Blob([new Uint8Array(160500)]));
  for(let i=0;i<161;i++) await writer.add("sample-"+i+".pdf",data);
  const buffer=Buffer.from(await (await writer.close()).arrayBuffer());
  console.log("Synthetic ZIP MiB",(buffer.length/1024**2).toFixed(1));
  return {name:"WhatsApp Chat with Synthetic weekly sports group and team lineups.zip",mimeType:"application/zip",buffer};
}

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3196"},windowsHide:true});
let browser;
try {
  await once(server.stdout,"data");
  browser=await chromium.launch({channel:"chrome"});
  const ctx=await browser.newContext({hasTouch:true,isMobile:true,locale:"en-US",viewport:{width:375,height:720}});
  const p=await ctx.newPage();
  const el=q=>p.locator(q);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  await p.goto("http://127.0.0.1:3196/app/#whatsapp");
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await p.getByRole("button",{name:"Import here",exact:true}).tap();
  const pick=async file=>{
    await el(".file-picker input").setInputFiles(file);
    await el(".import-results").waitFor();
  };
  const text=body=>({name:"Dates.txt",mimeType:"text/plain",buffer:Buffer.from(body)});
  await pick(await lineup());
  assert.deepEqual(await el(".stats strong").allTextContents(),["7,390","6","161"]);
  assert.match(await el(".attachment-notice summary").innerText(),/891 attachments missing/);
  assert.equal(await el(".import-warnings,.memory-warning,.date-options,.destination").count(),0);
  assert.doesNotMatch(await el(".import-body").innerText(),/37,018|Estimated space|1.8 GiB|unrecognized/);
  const fits=async()=>{
    assert.ok(await el(".import-body").evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    assert.ok(await el(".import-footer .primary").evaluate(e=>{
      const r=e.getBoundingClientRect();
      return r.bottom<=innerHeight && e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    }));
  };
  for(const [width,height] of [[375,720],[320,568],[568,320],[320,290],[1280,800]]) {
    await p.setViewportSize({width,height});
    await fits();
    assert.ok(await el(".attachment-notice summary").evaluate(e=>
      e.getBoundingClientRect().bottom<=document.querySelector(".import-footer").getBoundingClientRect().top
    ),"Missing attachment warning obscured at "+width+" × "+height);
    if(process.env.SNAPSHOTS) await p.screenshot({path:".cache/preview-"+width+"-"+height+".png"});
  }
  await p.setViewportSize({width:320,height:568});
  await el(".attachment-notice summary").tap();
  assert.match(await el(".attachment-notice").innerText(),/no matching file/);
  await el(".import-details > summary").tap();
  assert.match(await el(".import-details").innerText(),/37,018 continuation lines.*system notices.*Estimated space/s);
  await fits();
  await p.getByRole("combobox",{name:"Date order"}).selectOption("DMY");
  await el(".import-results").waitFor();
  assert.equal(await el(".import-details[open]").count(),0);
  await pick(text("26/01/2026, 10:00 - Alex: Hello\n25/01/2026, 09:00 - Jo: Earlier"));
  await el(".date-options summary").tap();
  await el(".date-options select").waitFor();
  assert.ok(await el(".import-dialog .primary").isEnabled());
  await pick("tests/fixtures/malformed.txt");
  assert.match(await el(".import-warnings").innerText(),/unrecognized/);
  await pick("tests/fixtures/android.txt");
  assert.equal(await el(".date-options,.attachment-notice,.import-warnings").count(),0);
  assert.ok(await el(".import-dialog .primary").isEnabled());
  await p.getByRole("button",{name:"Cancel"}).tap();
  assert.deepEqual(errors,[]);
  console.log("Compact preview, missing files, diagnostics, manual override, reversals and file changes passed offline");
} finally {
  await browser?.close();
  server.kill();
}
