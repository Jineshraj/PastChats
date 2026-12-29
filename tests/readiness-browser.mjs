// Local, optional production checks. Dependencies are installed only in .cache.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import resources from "../src/site/resources.json" with { type: "json" };

const tool=createRequire(resolve(".cache/readiness/runner.cjs"));
const puppeteer=tool("puppeteer-core");
const axe=tool("axe-core").source;
const exec={
  chrome:"C:/Program Files/Google/Chrome/Application/chrome.exe",
  edge:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  firefox:"C:/Program Files/Mozilla Firefox/firefox.exe"
};
const [engine="chrome",mode="smoke",fixture]=process.argv.slice(2);
const port=mode==="stress"?3144:3143;
const origin="http://127.0.0.1:"+port;
const staging=process.argv.includes("--staging");
const server=spawn(process.execPath,["scripts/preview.mjs",...(staging?["--staging"]:[])],{env:{...process.env,PORT:String(port)},windowsHide:true,stdio:["ignore","pipe","inherit"]});
let browser,page;
const issues=[];
async function audit(label) {
  // Browser automation runs the local checker in the test realm only.
  const result=await page.evaluate(async src=>{
    (0,eval)(src);
    const {violations}=await window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});
    return violations.map(v=>[v.id,v.nodes.length,v.nodes[0].target,v.nodes[0].failureSummary.slice(0,140)]);
  },axe);
  console.log("axe",label,JSON.stringify(result));
  if(result.length) issues.push(label+" accessibility");
}
async function click(s) {
  await page.waitForSelector(s,{visible:true});
  await page.click(s);
}
async function test() {
  assert.ok(await Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>false)]));
  browser=await puppeteer.launch({browser:engine==="firefox"?"firefox":"chrome",executablePath:exec[engine],headless:true,
    defaultViewport:{width:1280,height:780},protocolTimeout:180000});
  console.log(await browser.version());
  page=await browser.newPage();
  page.setDefaultTimeout(20000);
  if (engine==="chrome") await page.emulateTimezone("America/New_York");
  page.on("pageerror",e=>issues.push(String(e).slice(0,130)));
  page.on("request",req=>{
    const url=new URL(req.url());
    if (["blob:","data:"].includes(url.protocol)) return;
    if(url.origin!==origin || req.method()!=="GET" || url.search || (engine!=="firefox" && req.postData())) issues.push("Unexpected request "+url.pathname);
  });
  if(mode==="audit") {
    for(const path of ["/","/guides/",...Object.keys(resources),"/whatsapp/","/guides/whatsapp/","/guides/messenger/","/telegram/","/guides/telegram/","/messenger/","/instagram/","/guides/instagram/"]) {
      const response=await page.goto(origin+path);
      if (/^\/guides\/.+\/$/.test(path)) assert.match(await page.$eval("article",e=>e.innerText),/Import chat in My Archives or Import here/);
      if (/^\/(whatsapp|telegram|messenger|instagram)\/$/.test(path)) assert.match(await page.$eval("body",e=>e.innerText),/Choose Import here/);
      if (staging) {
        assert.match(response.headers()["x-robots-tag"],/noindex/);
        assert.match(await page.$eval('meta[name="robots"]',e=>e.content),/noindex/);
      }
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
      await page.waitForFunction(()=>performance.getEntriesByName("first-contentful-paint").length>0,{timeout:2500}).catch(()=>{});
      await audit(path);
      console.log(path,await page.evaluate(()=>({
        bytes:performance.getEntriesByType("resource").reduce((n,r)=>n+r.encodedBodySize,0)+performance.getEntriesByType("navigation")[0].encodedBodySize,
        fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
        dom:performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd,
      })));
      for (const width of [320,360,375,390,568,768,1280]) {
        await page.setViewport({width,height:width===568?320:740});
        if(width===320) {
          await audit(path+" mobile");
          if(path==="/support/") {
            for(const item of await page.$$("summary")) await item.click();
            assert.equal((await page.$$("details[open]")).length,5);
            await audit("expanded help");
          }
          if(path.startsWith("/guides/") && path!=="/guides/") {
            console.log(path,"mobile height",await page.evaluate(()=>document.documentElement.scrollHeight));
            const target="/app/#"+path.split("/")[2];
            assert.equal(await page.$eval(".guide-bar .btn",e=>e.getAttribute("href")),target);
            for (const id of ["import","limits","prepare"]) {
              await click('nav a[href="#'+id+'"]');
              await page.waitForFunction(id=>location.hash==="#"+id,{},id);
              assert.ok(await page.evaluate(id=>{
                const heading=document.getElementById(id).getBoundingClientRect();
                const bar=document.querySelector(".guide-bar").getBoundingClientRect();
                return heading.top>=bar.bottom && heading.bottom<=innerHeight && bar.top===0;
              },id),path+" "+id+" obscured");
            }
          }
        }
        if(path==="/" && width===320 && process.argv.includes("--screenshots"))
          await page.screenshot({path:".cache/readiness/home.png",fullPage:true});
        if (await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)) issues.push("overflow "+path+width);
      }
    }
  }
  await page.goto(origin+"/app/");
  await page.waitForSelector(".file-row");
  await page.waitForFunction(()=>navigator.serviceWorker?.controller);
  if(mode==="stress") {
    process.stdin.once("data",()=>browser.close());
    process.stdin.unref();
    console.log("BEGIN",Date.now());
    await click(".rail-actions button");
    assert.match(await page.$eval(".import-dialog",e=>e.innerText),/run out of memory/);
    await click(".import-limits summary");
    assert.match(await page.$eval(".import-dialog",e=>e.innerText),/1\.8 GiB of browser memory/);
    await (await page.$("input[type=file]")).uploadFile(resolve(fixture));
    await page.waitForSelector(".import-results,.import-dialog [role=alert]",{timeout:120000});
    assert.ok(await page.$(".import-results"));
    if (await page.$('#file-review')) await click('#file-review input[value="keep"]');
    const start=Date.now();
    await click(".import-dialog button.primary");
    await page.waitForSelector(".chat-scroll article,.import-dialog [role=alert]",{timeout:240000});
    assert.ok(await page.$(".chat-scroll article"));
    await click(".health-button");
    const health=await page.$eval(".health dl",e=>e.innerText.replace(/\s+/g," "));
    console.log("END",Date.now(),Date.now()-start,health);
    if (process.argv.includes("--backup")) {
      assert.match(health,/Original files saved 16 /);
      await click('.health [title="Close"]');
      await page.evaluate(()=>{
        window.showSaveFilePicker=async()=> (await navigator.storage.getDirectory()).getFileHandle("boundary.pastchats.zip",{create:true});
      });
      await click(".rail > .tree-row");
      await click(".backup-dialog .check input");
      const began=Date.now();
      await click(".backup-dialog .primary");
      await page.waitForFunction(()=>document.querySelector(".backup-dialog [role=alert]") ||
        document.querySelector(".backup-dialog")?.innerText.includes("Backup saved to disk."),{timeout:240000});
      assert.equal(await page.$(".backup-dialog [role=alert]"),null);
      const size=await page.evaluate(async()=>{
        const file=await (await window.showSaveFilePicker()).getFile();
        const transfer=new DataTransfer();
        transfer.items.add(file);
        const input=document.querySelector(".restore-pick input");
        input.files=transfer.files;
        input.dispatchEvent(new Event("change",{bubbles:true}));
        return file.size;
      });
      console.log("Backup bytes",size,"export ms",Date.now()-began);
      assert.ok(size>1024**3 && size<=2*1024**3);
      const verify=Date.now();
      await page.waitForSelector(".restore-summary,.backup-dialog [role=alert]",{timeout:240000});
      assert.match(await page.$eval(".restore-summary",e=>e.innerText),/1 chat · 16 messages · 0 bookmarks\s+16 files/);
      console.log("Verify ms",Date.now()-verify);
      const restore=Date.now();
      await click(".restore-summary .primary");
      await page.waitForFunction(()=>document.querySelector(".backup-dialog [role=alert]") ||
        document.querySelector(".backup-dialog")?.innerText.includes("Backup restored."),{timeout:240000});
      assert.equal(await page.$(".backup-dialog [role=alert]"),null);
      await page.waitForFunction(()=>document.querySelector(".storage-numbers strong")?.innerText==="2");
      console.log("Restore ms",Date.now()-restore);
      assert.deepEqual(issues,[]);
    }
    return;
  }
  if(engine!=="firefox"){
    const cdp=await page.createCDPSession();
    const errors=await cdp.send("Page.getInstallabilityErrors");
    console.log("Installability",JSON.stringify(errors));
    if(errors.installabilityErrors.length) issues.push("installability");
  }
  if(mode==="audit") {
    await audit("workspace");
    await page.setViewport({width:320,height:568});
    await click(".preview button");
    await page.waitForSelector(".export-help[open]");
    await audit("mobile export guide");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".export-help[open]",{hidden:true});
    await page.setViewport({width:1280,height:740});
  }
  async function load(name) {
    await click(".rail-actions button");
    await (await page.$('input[type="file"]')).uploadFile(resolve("tests/fixtures/"+name));
    await page.waitForSelector(".import-results");
    if (name==="Family.zip") {
      if (mode==="audit") await audit("unlinked files");
      await click('#file-review input[value="keep"]');
    }
    if(mode==="audit" && name==="android.txt") await audit("preview");
    await click(".import-dialog button.primary");
    await page.waitForSelector(".import-dialog",{hidden:true});
    await page.waitForSelector(".chat-scroll article");
  }
  await load("android.txt");
  await click('header [title="Search messages"]');
  await page.waitForSelector(".find-query input");
  await page.type(".find-query input","നമസ്കാരം");
  await page.waitForSelector(".find-result button");
  if(mode==="audit") await audit("search");
  await click(".find-result button");
  await click('.is-target [title="Message actions"]');
  if (mode==="audit") await audit("message actions");
  await click('.action-sheet[open] .sheet-items button:nth-child(3)');
  await page.waitForSelector('.is-target [title="Remove bookmark"]');
  await click('[title="Close results"]');
  if(mode==="audit") await audit("viewer");
  await load("Family.zip");
  await page.waitForFunction(()=>document.querySelector(".image-open img")?.naturalWidth>0);
  if (mode==="audit") {
    await page.setViewport({width:320,height:568});
    await click(".reading-settings");
    await page.waitForSelector(".reading-dialog[open]");
    await audit("mobile reading settings");
    await click('.reading-dialog [title="Close"]');
    await click(".viewer-nav nav button:nth-child(2)");
    await page.waitForSelector(".gallery-source button");
    await audit("mobile gallery navigation");
    await click(".viewer-nav nav button:nth-child(1)");
    await page.setViewport({width:1280,height:780});
  }
  await click(".rail > .tree-row");
  await page.waitForSelector(".backup-dialog");
  if(mode==="audit") await audit("storage");
  await click('.backup-dialog [title="Close"]');
  const {checkTelegram}=await import("./telegram-browser.mjs");
  await checkTelegram(page,click,mode==="audit"?audit:null);
  const {checkMessenger}=await import("./messenger-browser.mjs");
  await checkMessenger(page,click,mode==="audit"?audit:null);
  const {checkInstagram}=await import("./instagram-browser.mjs");
  await checkInstagram(page,click,mode==="audit"?audit:null);
  await page.setViewport({width:360,height:740});
  await page.waitForSelector(".expand",{visible:true});
  if(process.argv.includes("--screenshots")) await page.screenshot({path:".cache/readiness/chat.png"});
  await click(".expand");
  await page.waitForFunction(()=>document.activeElement?.title==="Close sidebar" && document.querySelector("main").inert);
  await page.keyboard.press("Escape");
  await page.waitForFunction(()=>document.activeElement?.title==="Open sidebar" && !document.querySelector("main").inert);
  const exited=once(server,"exit");
  server.kill();
  await exited;
  await page.reload({waitUntil:"domcontentloaded"});
  await page.waitForSelector(".chat-scroll article");
  await page.waitForSelector(".reactions");
  await page.waitForSelector('[title="Remove bookmark"]');
  await click('header [title="Bookmarks"]');
  await click(".find-result button");
  await page.waitForSelector('.is-target [title="Remove bookmark"]');
  console.log("Offline reload with server stopped, Unicode search, TXT, ZIP image, bookmark and narrow layout passed");
  assert.deepEqual(issues,[]);
}
try { await test(); }
catch(error) {
  console.error(engine,issues,await page?.evaluate(()=>document.querySelector("[role=alert]")?.textContent).catch(()=>""),error.message.slice(0,400));
  process.exitCode=1;
} finally {
  await browser?.close();
  if(!server.killed) server.kill();
}
