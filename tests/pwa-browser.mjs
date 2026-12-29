import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";

const origin="http://127.0.0.1:3146";
const preview=spawn(process.execPath,["scripts/preview.mjs"],{
  env:{...process.env,PORT:"3145"},windowsHide:true,stdio:["ignore","pipe","inherit"]
});
const ready=Promise.race([once(preview.stdout,"data"),once(preview,"exit").then(()=>false)]);
let revision="old", browser, wrongIcon=false, iconRequests=0;
const source=await readFile("out/app/sw.js","utf8");
// Only this isolated test server alters the version. Simulate one broken
// release before offering the unmodified production worker.
const server=createServer(async(req,res)=>{
  try {
    const upstream=await fetch("http://127.0.0.1:3145"+req.url,{redirect:"manual"});
    let body=Buffer.from(await upstream.arrayBuffer());
    if(req.url==="/app/icon-192.png") {
      iconRequests++;
      if(wrongIcon) body=Buffer.from("wrong version");
    }
    if(req.url==="/app/sw.js" && revision!=="current") {
      let sw=source.replace(/pastchats-shell-[0-9a-f]+/,"pastchats-shell-"+revision);
      if(revision==="broken") sw=sw.replace("/app/search-worker.js","/app/absent.js");
      body=Buffer.from(sw);
    }
    const headers=Object.fromEntries(upstream.headers);
    delete headers["transfer-encoding"];
    headers["content-length"]=body.length;
    res.writeHead(upstream.status,headers).end(body);
  } catch {res.writeHead(503).end();}
});
try {
  assert.ok(await ready);
  server.listen(3146,"127.0.0.1");
  await once(server,"listening");
  const desktop=process.argv.includes("--desktop");
  const context=await chromium.launchPersistentContext("",{
    channel:process.argv.includes("--edge")?"msedge":"chrome", headless:!desktop,
    ...(desktop ? {viewport:null} : {})
  });
  browser=context;
  console.log(context.browser()?.version());
  const page=await context.newPage();
  page.setDefaultTimeout(20000);
  await page.goto(origin+"/");
  // Native version 10 corresponds to Dexie 1. Seed the real browser
  // database before allowing the workspace to run its migrations.
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open("PastChatsDB",10);
    open.onupgradeneeded=()=>{
      for (const name of ["folders","conversations"]) {
        const table=open.result.createObjectStore(name,{keyPath:"id"});
        for(const field of ["parentId","platform",...(name==="conversations"?["lastOpenedAt"]:[])])
          table.createIndex(field,field);
        const meta={platform:"whatsapp",createdAt:100,updatedAt:100};
        if(name==="folders") {
          for (const platform of ["whatsapp","telegram","messenger"]) table.add({...meta,platform,id:platform,name:platform,parentId:"root",kind:"platform"});
          table.add({...meta,id:"legacy",parentId:"whatsapp",kind:"folder",name:"Legacy folder"});
        } else table.add({...meta,id:"chat",name:"Saved entry",kind:"conversation",parentId:"legacy",favorite:true,lastOpenedAt:0});
      }
    };
    open.onsuccess=()=>{open.result.close();resolve();};
    open.onerror=()=>reject(open.error);
  }));
  await page.goto(origin+"/app/#legacy");
  await page.locator('main [title="Saved entry"]').waitFor();
  await page.locator('[data-offline="ready"]').waitFor();
  await page.waitForFunction(async()=> (await navigator.serviceWorker.getRegistration("/app"))?.active?.state==="activated");
  assert.equal(await page.evaluate(async()=> (await navigator.serviceWorker.ready).scope), origin+"/app/");
  // Eviction must not mix releases. A later reconnect should repair the same cache.
  wrongIcon=true;
  const before=iconRequests;
  await page.evaluate(async()=>{
    const c=await caches.open("pastchats-shell-old");
    if(!await c.match("/app/icon-192.png")) throw Error("Missing icon at install");
    await c.delete("/app/icon-192.png");
    dispatchEvent(new Event("pageshow"));
  });
  await page.locator('[data-offline="unavailable"]').waitFor();
  const cached=()=>page.evaluate(async()=>!!await (await caches.open("pastchats-shell-old")).match("/app/icon-192.png"));
  assert.ok(iconRequests>before);
  assert.equal(await cached(),false);
  await context.setOffline(true);
  await page.waitForFunction(()=>!navigator.onLine);
  wrongIcon=false;
  await context.setOffline(false);
  await page.locator('[data-offline="ready"]').waitFor();
  assert.equal(await cached(),true);
  console.log("Rejected mismatched bytes and repaired missing asset on reconnect.");
  assert.equal(await page.evaluate(()=>new Promise(resolve=>{
    const r=indexedDB.open("PastChatsDB");
    r.onsuccess=()=>{resolve(r.result.version);r.result.close();};
  })),40);
  await page.waitForFunction(()=>document.querySelector(".rail")?.innerText.includes("Instagram"));
  console.log("v1 to v4 migration retained nested conversation and added Instagram");
  await page.locator(".rail-actions button").first().click();
  await page.locator('input[type=file]').setInputFiles("tests/fixtures/android.txt");
  await page.locator(".import-dialog .primary").click();
  await page.locator(".chat-scroll article").first().waitFor();
  const chat=page.url();
  revision="broken";
  const update=()=>page.evaluate(async()=>{
    const reg=await navigator.serviceWorker.ready;
    const result=new Promise(resolve=>{
      reg.addEventListener("updatefound",()=>{
        const sw=reg.installing;
        const observe=()=>{
          if(["installed","redundant"].includes(sw.state)) resolve(sw.state);
        };
        sw.addEventListener("statechange",observe);
        observe();
      },{once:true});
    });
    await reg.update();
    return Promise.race([result,new Promise(r=>setTimeout(()=>r(JSON.stringify({
      active:reg.active?.state,installing:reg.installing?.state,waiting:reg.waiting?.state
    })),15000))]);
  });
  assert.equal(await update(),"redundant");
  await page.waitForFunction(async()=>!(await navigator.serviceWorker.ready).installing);
  assert.ok((await page.evaluate(()=>caches.keys())).includes("pastchats-shell-old"));
  await page.locator('[data-offline="ready"]').waitFor();
  assert.equal(await page.locator(".rail-footer strong").count(),0);
  revision="current";
  assert.equal(await update(),"installed");
  assert.ok(await page.evaluate(async()=>!!(await navigator.serviceWorker.ready).waiting));
  await page.locator(".rail-footer strong").waitFor();
  assert.match(await page.locator(".rail-footer").innerText(),/Update ready.*close all PastChats/s);
  await page.setViewportSize({width:320,height:568});
  await page.locator('.expand[data-update="true"]').click();
  await page.locator(".rail-footer strong").waitFor();
  if (process.env.LAUNCH_SHOTS) await page.screenshot({path:".cache/launch-update.png"});
  await page.setViewportSize({width:568,height:300});
  assert.ok(await page.locator(".rail > nav").evaluate(nav=>nav.clientHeight>=84));
  await page.locator(".rail-footer strong").scrollIntoViewIfNeeded();
  assert.ok(await page.locator(".rail").evaluate(rail=>rail.scrollWidth<=rail.clientWidth));
  await page.locator('[title="Close sidebar"]').click();
  assert.equal(page.url(),chat);
  await page.close();
  const fresh=await context.newPage();
  // Observe activation outside the workspace scope. Reopening a controlled
  // tab immediately can keep the old version alive on a slow device.
  await fresh.goto(origin+"/");
  await fresh.waitForFunction(async()=>{
    const names=await caches.keys();
    const reg=await navigator.serviceWorker.getRegistration("/app/");
    return !reg.waiting && reg.active?.state==="activated" &&
      names.length===1 && /^pastchats-shell-[a-f0-9]+$/.test(names[0]);
  });
  await context.setOffline(true);
  await fresh.goto(chat);
  await fresh.locator('[data-offline="ready"]').waitFor();
  await fresh.reload();
  await fresh.locator('[data-offline="ready"]').waitFor();
  assert.equal(await fresh.locator(".rail-footer strong").count(),0);
  for (const path of ["/app","/app/index.html","/app/"]) {
    const cold=await context.newPage();
    await cold.goto(origin+path+"#legacy");
    await cold.locator('main [title="Saved entry"]').waitFor();
    assert.equal(cold.url(),origin+"/app/#legacy");
    await cold.close();
  }
  console.log("Offline aliases preserved fragments, cache loss detected and update notice cleared");
  await fresh.locator(".chat-scroll article").first().waitFor();
  assert.match(await fresh.locator(".chat-scroll").innerText(),/നമസ്കാരം/);
  console.log("Failed update retained active cache, valid update waited for tab close, refreshed offline with data");
  if(process.argv.includes("--install")){
    await context.setOffline(false);
    const client=await context.newCDPSession(fresh);
    const params={manifestId:origin+"/app/"};
    await client.send("PWA.install",params);
    try {
      // Automation can install in browser-tab mode even with a standalone manifest.
      // Select windowed launch only for this disposable test installation.
      if(desktop) await client.send("PWA.changeAppUserSettings",{...params,displayMode:"standalone"});
      const launched=await client.send("PWA.launch",params);
      assert.ok(launched.targetId);
      if(desktop) {
        // The launch acknowledgement can arrive before the app window attaches.
        let standalone;
        const deadline=Date.now()+20000;
        while(!standalone && Date.now()<deadline) {
          for(const tab of context.pages()) {
            if(!tab.url().startsWith(params.manifestId)) continue;
            if(await tab.evaluate(()=>matchMedia("(display-mode: standalone)").matches).catch(()=>false)) {
              standalone=tab;
              break;
            }
          }
          if(!standalone) await new Promise(resolve=>setTimeout(resolve,200));
        }
        if(!standalone) {
          const {targetInfo}=await client.send("Target.getTargetInfo",{targetId:launched.targetId});
          console.log("Launch target",targetInfo.type,targetInfo.url,"attached",targetInfo.attached);
          throw Error("No standalone app window detected");
        }
        // The manifest starts at the library root. The migrated chat is inside a folder.
        await standalone.goto(origin+"/app/#legacy");
        await standalone.locator('main [title="Saved entry"]').waitFor();
        await context.setOffline(true);
        await standalone.reload();
        await standalone.locator('main [title="Saved entry"]').waitFor();
        console.log("Standalone display, migrated library and offline reload confirmed");
      }
      console.log("Isolated PWA installed and launched");
    } finally {
      await client.send("PWA.uninstall",params);
      console.log("Removed temporary PWA");
    }
  }
} finally {
  await browser?.close();
  server.close();
  preview.kill();
}
