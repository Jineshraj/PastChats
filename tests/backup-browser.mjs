// Optional production check using local Chrome. See docs/backup.md.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { stat } from "node:fs/promises";
import assert from "node:assert/strict";

const origin="http://127.0.0.1:3132";
const server=spawn(process.execPath,["scripts/preview.mjs"],{
  env:{...process.env,PORT:"3132"},windowsHide:true,stdio:["ignore","pipe","inherit"]
});
const ready=Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>false)]);
let browser,page;
const issues=[];
const large=process.argv.includes("--large");
const el=s=>page.locator(s);
const click=s=>el(s).first().click();
async function fresh() {
  const ctx=await browser.newContext({acceptDownloads:true,hasTouch:true});
  ctx.on("request",r=>{
    const url=new URL(r.url());
    if (url.protocol==="blob:" || url.protocol==="data:") return;
    if (url.origin!==origin || url.search || r.method()!=="GET" || r.postData() ||
      !/^\/(?:app\/(?:sw\.js|manifest\.webmanifest|icon-\d+\.png|(?:import|search|backup)-worker\.js)?|_next\/static\/[\w./~-]+|archive\.svg)$/.test(url.pathname)) issues.push(r.url());
  });
  page=await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror",e=>issues.push(e.message));
  await page.goto(origin+"/app/");
  await el(".file-row").first().waitFor();
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await ctx.setOffline(true);
  await page.reload();
}
async function choose(file) {
  await click(".rail-actions button");
  await el(".import-dialog input[type=file]").setInputFiles(file);
  await el(".import-results").waitFor({timeout:60000});
}
async function save() {
  await click(".import-dialog .primary");
  await el(".import-dialog").waitFor({state:"detached",timeout:150000});
  await el(".chat-scroll article").first().waitFor();
}
const backup=()=>page.locator("aside").getByText("Backup & storage").click();
const close=()=>click('.backup-dialog [title="Close"]');
const payload={name:"Earlier.txt",mimeType:"text/plain",buffer:Buffer.from("31/01/2026, 12:30 PM - Alex: photo.jpg (file attached)\n")};

async function snapshot(){
  return page.evaluate(async ()=>{
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open("PastChatsDB");
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
    });
    async function read(store,call) {
      return new Promise((resolve,reject)=>{
        const r=call(db.transaction(store).objectStore(store));
        r.onsuccess=()=>resolve(r.result);
        r.onerror=()=>reject(r.error);
      });
    }
    const rows=await read("conversations",s=>s.getAll());
    const results=[];
    for (const chat of rows) {
      const range=IDBKeyRange.bound([chat.id,0],[chat.id,Infinity]);
      const keys=await read("files",s=>s.getAllKeys(range));
      const media=[];
      for (const key of keys) {
        const {blob}=await read("files",s=>s.get(key));
        media.push(Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join(""));
      }
      const count=await read("messages",s=>s.count(range));
      const messages=[];
      for(let n=0;n<count;n+=512) {
        const batch=IDBKeyRange.bound([chat.id,n],[chat.id,n+512],false,true);
        const rows=await read("messages",s=>s.getAll(batch));
        const text=JSON.stringify(rows.map(({conversationId,attachments,...row})=>({
          ...row,refs:attachments?.map(a=>a.index) ?? [],
        })));
        const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
        messages.push(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join(""));
      }
      const bookmarks=(await read("bookmarks",s=>s.getAllKeys(range))).map(k=>k[1]);
      results.push({name:chat.name,imports:chat.imports,media,count,messages,bookmarks});
    }
    db.close();
    return results.sort((a,b)=>a.name.localeCompare(b.name));
  });
}
try {
  assert.ok(await ready);
  browser=await chromium.launch({channel:"chrome",headless:true});
  await fresh();
  await click('.file-row [title="WhatsApp"]');
  await click('[title="Create new"]');
  await page.getByRole("button",{name:"New folder",exact:true}).click();
  await el("input[name=name]").fill("Synthetic");
  await click("dialog .primary");
  await page.getByRole("heading",{name:"Synthetic"}).waitFor();
  await choose(payload);
  await save();
  await page.getByText("Missing attachment",{exact:true}).waitFor();
  await click('.chat-scroll [title="Message actions"]');
  await page.getByRole("button",{name:"Bookmark message",exact:true}).click();
  await el('.chat-scroll [title="Remove bookmark"]').waitFor();
  await choose("tests/fixtures/Android.zip");
  await page.getByLabel("Import into").selectOption({index:1});
  await page.getByText("Merge preview",{exact:true}).waitFor();
  assert.equal(await el(".import-dialog .check input:checked").count(),0);
  await el(".import-dialog .check input").first().check();
  await el(".import-dialog .check input").last().check();
  await save();
  await page.locator(".chat-tools").getByText("2 messages",{exact:true}).waitFor();
  await el(".image-open img").first().waitFor();
  await choose("tests/fixtures/Family.zip");
  await save();
  if (large) {
    await choose("tests/fixtures/large.zip");
    await save();
    await page.getByText("10,000 messages",{exact:true}).waitFor();
  }
  const old=await snapshot();
  assert.equal(old[0].imports[1].recovered,1);
  assert.deepEqual(old[0].bookmarks,[0]);
  if (large) assert.equal(old.find(c=>c.name==="large").media.length,64);
  // Substitute the native picker, but pass a real isolated file handle to
  // the production worker. The test profile is removed when Chrome exits.
  await page.evaluate(()=>{
    window.showSaveFilePicker=async()=> (await navigator.storage.getDirectory()).getFileHandle("test.pastchats.zip",{create:true});
  });
  await backup();
  await el(".backup-dialog .check input").check();
  await click(".backup-dialog .primary");
  await page.getByText("Backup saved to disk.",{exact:true}).waitFor({timeout:90000});
  const direct=await page.evaluate(async()=>{
    const file=await (await window.showSaveFilePicker()).getFile();
    const transfer=new DataTransfer();
    transfer.items.add(file);
    const input=document.querySelector(".restore-pick input");
    input.files=transfer.files;
    input.dispatchEvent(new Event("change",{bubbles:true}));
    return file.size;
  });
  await el(".restore-summary").waitFor({timeout:90000});
  assert.match(await el(".restore-summary").innerText(),/1 chat ·/);
  console.log("Single chat streamed and verified",direct,"bytes");
  await close();
  await backup();
  await el(".backup-dialog select").selectOption("root");
  if (large) {
    await click(".backup-dialog .primary");
    await page.locator(".backup-dialog").getByText("Cancel",{exact:true}).click();
    await page.getByText("Cancelled.",{exact:true}).waitFor();
  }
  const start=performance.now();
  const download=page.waitForEvent("download",{timeout:120000});
  await click(".backup-dialog .primary");
  const output=await download;
  const path=await output.path();
  assert.match(output.suggestedFilename(),/\.pastchats\.zip$/);
  console.log("ZIP bytes",(await stat(path)).size,"export ms",Math.round(performance.now()-start));
  await close();
  await fresh();
  await page.setViewportSize({width:360,height:740});
  await page.locator("main").getByText("Backup & storage").tap();
  await el(".restore-pick input").setInputFiles({name:"truncated.pastchats.zip",mimeType:"application/zip",buffer:Buffer.from("broken")});
  await el(".backup-dialog [role=alert]").waitFor();
  assert.deepEqual(await snapshot(),[]);
  const verify=performance.now();
  await el(".restore-pick input").setInputFiles(path);
  await el(".restore-summary").waitFor({timeout:120000});
  console.log("Verify ms",Math.round(performance.now()-verify));
  assert.ok(await el(".backup-dialog").evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert.deepEqual(await snapshot(),[]);
  const restore=performance.now();
  await el(".restore-summary .primary").tap();
  await page.getByText(/Backup restored/).waitFor({timeout:150000});
  console.log("Restore ms",Math.round(performance.now()-restore));
  await close();
  await page.reload();
  assert.deepEqual(await snapshot(),old);
  await click('.file-row [title="WhatsApp"]');
  await page.locator("main").getByText("Synthetic",{exact:true}).waitFor();
  assert.deepEqual(issues,[]);
  console.log("Fresh offline restore, mobile, merge, bookmarks, media hashes and network checks passed");
} catch(error) {
  if (page) console.log(issues,(await page.locator("body").innerText()).slice(-1500));
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
