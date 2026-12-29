// Offline, synthetic checks on the latest local staging build. See docs/backup.md.
import { readFile } from "node:fs/promises";
import { snapshot } from "./library-snapshot.mjs";
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { telegramZip } from "./telegram-fixture.mjs";
import { messengerZip } from "./messenger-fixture.mjs";
import { instagramZip } from "./instagram-fixture.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3190"},windowsHide:true});
const zip=async f=>({name:f.name,mimeType:"application/zip",buffer:Buffer.from(await f.arrayBuffer())});
let browser;
try {
  await once(server.stdout,"data");
  browser=await chromium.launch({channel:"chrome"});
  const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:375,height:667}});
  const p=await context.newPage();
  const errors=[];
  context.on("request",r=>{
    const u=new URL(r.url());
    if(!["blob:","data:"].includes(u.protocol) &&
      (!["http://127.0.0.1:3190","http://localhost:3190"].includes(u.origin) || u.search || r.method()!=="GET" || r.postData())) errors.push("Unexpected request");
  });
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(12000);
  const el=q=>p.locator(q);
  const button=name=>p.getByRole("button",{name,exact:true});
  const tap=q=>el(q).first().tap();
  const size=(width,height)=>p.setViewportSize({width,height});
  const visible=async q=> {
    const element=el(q).first();
    await element.waitFor();
    assert.ok(await element.evaluate(e=>{
      const rect=e.getBoundingClientRect();
      return rect.top>=0 && rect.bottom<=innerHeight &&
        e.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
    }),q+" is clipped or obscured");
  };
  const tab=name=>el(".viewer-nav").getByRole("button",{name,exact:true}).tap();
  const choose=async (file,platform)=>{
    await el(".file-picker input").setInputFiles(file);
    if (platform!=="WhatsApp") {
      await tap(".pick-list input");
      await tap(".import-dialog .primary");
    }
    await el(".import-results").waitFor();
  };
  await p.goto("http://127.0.0.1:3190/app/");
  await el(".file-row").first().waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await context.setOffline(true);
  const ready='[data-offline="ready"]';
  await tap(".expand");
  await visible(ready);
  await tap('[title="Close sidebar"]');
  const decode=async image=>{
    await image.waitFor();
    await image.evaluate(i=>i.decode());
  };
  // Compare archive metadata separately from the snapshot of message and media hashes.
  const metadata=()=>p.evaluate(async()=>{
    const db=await new Promise(resolve=>{
      const r=indexedDB.open("PastChatsDB");
      r.onsuccess=()=>resolve(r.result);
    });
    const read=store=>new Promise(resolve=>{
      const r=db.transaction(store).objectStore(store).getAll();
      r.onsuccess=()=>resolve(r.result);
    });
    const assets=await read("assets");
    const reports=(await read("conversations")).map(c=>c.summary.report);
    db.close();
    return {assets,reports};
  });
  for (const [platform,width,file] of [
    ["WhatsApp",320,"tests/fixtures/Android.zip"],
    ["Telegram",375,await zip(await telegramZip())],
    ["Messenger",360,await zip(await messengerZip())],
    ["Instagram",390,await zip(await instagramZip())]
  ]) {
    await size(width,568);
    await tap('.file-row [title="'+platform+'"]');
    await button("Import here").tap();
    await choose(file,platform);
    await tap(".import-dialog .primary");
    await el(".chat-scroll article").first().waitFor();
    const before=await snapshot(p), flags=await metadata();
    await tab("Media");
    const card=el(".gallery-card").filter({has:el(".image-open")}).first();
    const image=card.locator("img").first();
    await decode(image);
    await image.dispatchEvent("error");
    await visible(".file-warning .btn");
    if (process.env.LAUNCH_SHOTS && width===320) await p.screenshot({path:".cache/launch-retry.png"});
    await tap(".file-warning .btn");
    await decode(image);
    await image.tap();
    const full=el(".media-modal[open] img");
    await decode(full);
    await full.dispatchEvent("error");
    await visible(".media-modal[open] .file-warning .btn");
    await tap(".media-modal[open] .file-warning .btn");
    await decode(full);
    await tap('.media-modal[open] [title="Close viewer"]');
    await decode(image);
    assert.deepEqual(await snapshot(p),before);
    assert.deepEqual(await metadata(),flags);
    if (platform==="Instagram") {
      await tab("Audio");
      await p.getByText("File does not match its format",{exact:true}).waitFor();
      assert.equal(await el(".file-warning .btn").count(),0);
      assert.equal(await el(".gallery-card audio").count(),0);
      await el('.gallery-card [title="Download original"]').waitFor();
    }
    await tap(".mobile-parent");
    await el(".chat-scroll").waitFor();
    await tap(".mobile-parent");
    await button("Import here").waitFor();
    await tap(".mobile-parent");
    await el('.file-row [title="WhatsApp"]').waitFor();
    console.log(platform,width,"offline gallery, retry, full screen and metadata OK");
  }
  // Reproduce a pre-fix decoder flag in this isolated synthetic profile.
  await p.evaluate(()=>new Promise((resolve,reject)=>{
    const r=indexedDB.open("PastChatsDB");
    r.onsuccess=()=>{
      const db=r.result;
      const tx=db.transaction(["assets","conversations"],"readwrite");
      const chats=tx.objectStore("conversations");
      const assets=tx.objectStore("assets");
      const read=chats.getAll();
      read.onsuccess=()=>{
        const chat=read.result.find(c=>c.platform==="whatsapp");
        const find=assets.getAll();
        find.onsuccess=()=>{
          const a=find.result.find(a=>a.conversationId===chat.id && a.kind==="image");
          a.state="unsupported";
          assets.put(a);
          chat.summary.report.counts.available--;
          chat.summary.report.counts.unsupported++;
          chats.put(chat);
        };
      };
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>reject(tx.error);
    };
  }));
  const old=await snapshot(p);
  assert.equal(old.length,4);
  await tap(".expand");
  await tap("aside > button.tree-row");
  assert.match(await el(".backup-body").innerText(),/Before changing sites/);
  const download=p.waitForEvent("download");
  await tap(".backup-dialog .primary");
  const file=await download;
  const backup={name:file.suggestedFilename(),mimeType:"application/zip",buffer:await readFile(await file.path())};
  await el(".restore-pick input").setInputFiles(backup);
  await tap(".backup-contents summary");
  assert.match(await el(".backup-contents").innerText(),/4 name conflicts/);
  assert.equal(await el(".backup-contents li strong").count(),4);
  assert.deepEqual(await snapshot(p),old);
  await context.setOffline(false);
  const next=await context.newPage();
  next.on("pageerror",e=>errors.push(e.message));
  await next.goto("http://localhost:3190/app/");
  await next.locator(ready).waitFor({state:"attached"});
  await context.setOffline(true);
  assert.deepEqual(await snapshot(next),[]);
  await next.getByRole("button",{name:"Restore backup",exact:true}).tap();
  await next.locator(".restore-pick.primary").waitFor();
  assert.equal(await next.locator(".backup-actions button").count(),0);
  await next.locator(".restore-pick input").setInputFiles(backup);
  await next.locator(".backup-contents summary").tap();
  const details=await next.locator(".restore-summary").innerText();
  for(const name of [backup.name,"Full library","WhatsApp","Telegram","Messenger","Instagram"]) assert.ok(details.includes(name));
  assert.doesNotMatch(details,/name conflict/);
  assert.equal(await next.locator(".backup-contents li").count(),4);
  assert.ok(await next.locator(".backup-body").evaluate(e=>e.scrollWidth<=e.clientWidth));
  await next.locator(".backup-contents summary").tap();
  await next.locator(".restore-summary .primary").tap();
  await next.getByText(/Backup restored/).waitFor();
  assert.deepEqual(await snapshot(next),old);
  assert.deepEqual(await snapshot(p),old);
  await next.reload();
  await next.locator('.file-row [title="WhatsApp"]').tap();
  await next.locator(".file-row .file-name").first().tap();
  await next.locator(".viewer-nav").getByText("Media",{exact:true}).tap();
  await next.getByRole("button",{name:"Retry preview"}).tap();
  await decode(next.locator(".gallery-card img").first());
  assert.deepEqual(await snapshot(next),old);
  // A migration must leave the source usable even if the destination is abandoned.
  await p.reload();
  await el(".file-row").first().waitFor();
  assert.deepEqual(await snapshot(p),old);
  await tap(".expand");
  await tap("aside > button.tree-row");
  const secondDownload=p.waitForEvent("download");
  await tap(".backup-dialog .primary");
  const secondFile=await secondDownload;
  assert.ok((await readFile(await secondFile.path())).length>0);
  await el(".restore-pick input").setInputFiles(await secondFile.path());
  await el(".restore-summary").waitFor();
  assert.deepEqual(await snapshot(p),old);
  console.log("Original library reopened offline and created another verifiable backup after migration");
  // Simulate a large media total in this disposable profile only. This checks the
  // warning threshold and scope, without allocating 128 MiB or writing a download.
  await p.evaluate(()=>new Promise((resolve,reject)=>{
    const db=indexedDB.open("PastChatsDB");
    db.onerror=()=>reject(db.error);
    db.onsuccess=()=>{
      const tx=db.result.transaction("conversations","readwrite");
      const chats=tx.objectStore("conversations");
      const read=chats.index("platform").get("whatsapp");
      read.onsuccess=()=>{
        const chat=read.result;
        chat.summary.report.storedBytes=128*1024**2;
        chats.put(chat);
      };
      tx.oncomplete=()=>{db.result.close();resolve();};
      tx.onabort=()=>reject(tx.error);
    };
  }));
  await size(320,568);
  await p.reload();
  await tap(".expand");
  await tap("aside > button.tree-row");
  await el(".memory-warning").waitFor();
  assert.match(await el(".memory-warning").innerText(),/128.*memory/);
  assert.ok(await el(".backup-body").evaluate(e=>e.scrollWidth<=e.clientWidth));
  await el(".backup-dialog select").selectOption("telegram");
  assert.equal(await el(".memory-warning").count(),0);
  await el(".backup-dialog select").selectOption("whatsapp");
  await el(".memory-warning").waitFor();
  if(await el(".backup-dialog .check input").count()) {
    await el(".backup-dialog .check input").check();
    await p.getByText(/Streaming to your chosen file/).waitFor();
    assert.equal(await el(".memory-warning").count(),0);
  }
  console.log("Scoped large download warning passed at 320px using synthetic metadata");
  assert.deepEqual(errors,[]);
  console.log("Legacy flagged photo retried after four-platform cross-origin restore. Originals retained.");
} finally {
  await browser?.close();
  server.kill();
}
