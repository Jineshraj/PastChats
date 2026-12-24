// Run with the local Playwright setup in docs/backup.md. No personal files,
// credentials or production browser profile. The only inputs are synthetic.
import assert from "node:assert/strict";
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { snapshot } from "./library-snapshot.mjs";
import { single,telegramZip } from "./telegram-fixture.mjs";
import { recent,older,file,messengerZip } from "./messenger-fixture.mjs";
import { first,second,part,instagramZip } from "./instagram-fixture.mjs";

const origin=new URL(process.env.TEST_PAGES_ORIGIN || "http://127.0.0.1:3000").origin;
assert.ok(origin.startsWith("http://127.0.0.1:") || origin.startsWith("https://"));
const cases=[
  ["whatsapp","Hello","tests/fixtures/android.txt","tests/fixtures/Android.zip",2,1],
  ["telegram","Line one",new File([JSON.stringify(single)],"result.json"),await telegramZip(),7,3],
  ["messenger","café",[file(recent),file(older,2)],await messengerZip(),8,4],
  ["instagram","മലയാളം",[part(second,2),part(first)],await instagramZip(),5,2],
];
const payload=async f=>({name:f.name,mimeType:f.name.endsWith(".zip")?"application/zip":"application/json",buffer:Buffer.from(await f.arrayBuffer())});
const browser=await chromium.launch({channel:"chrome",headless:true});
const issues=[];
let page;
const el=s=>page.locator(s);
const click=s=>el(s).first().click();
const storage=()=>el("aside").getByText("Backup & storage").click();
const close=()=>click('.backup-dialog [title="Close"]');

async function fresh() {
  const context=await browser.newContext({acceptDownloads:true});
  context.on("request",r=>{
    const u=new URL(r.url());
    if (["blob:","data:"].includes(u.protocol)) return;
    if (u.origin!==origin || u.search || r.method()!=="GET" || r.postData() ||
        !/^\/(?:app\/(?:sw\.js|manifest\.webmanifest|icon-\d+\.png|(?:import|search|backup)-worker\.js)?|_next\/static\/[\w./~-]+|archive\.svg)$/.test(u.pathname))
      issues.push("unexpected request");
  });
  page=await context.newPage();
  page.on("pageerror",e=>issues.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto(origin+"/app/");
  await el(".file-row").first().waitFor();
  await page.waitForFunction(()=>navigator.serviceWorker?.controller);
  await context.setOffline(true);
  await page.reload();
  await el(".file-row").first().waitFor();
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.deepEqual(await snapshot(page),[]);
}

async function save(platform,input,pick=false) {
  await click(".rail-actions button");
  const files=typeof input==="string"?input:await Promise.all([input].flat().map(payload));
  await el(".file-picker input").setInputFiles(files);
  if (pick) {
    await click(".pick-list input");
    await click(".import-dialog .primary");
  }
  await el(".import-results").waitFor();
  assert.equal(await page.getByLabel("Destination folder").inputValue(),platform);
  await click(".import-dialog .primary");
  await el(".import-dialog").waitFor({state:"detached"});
  await el(".chat-scroll article").first().waitFor();
}

async function inspect(query,bookmark) {
  await page.waitForFunction(()=>document.querySelector(".image-open img")?.naturalWidth>0);
  await click(".viewer-nav nav button:nth-child(2)");
  await page.waitForFunction(()=>document.querySelector(".gallery-grid img")?.naturalWidth>0);
  await click(".viewer-nav nav button:nth-child(1)");
  await click('header [title="Search messages"]');
  await el(".find-query input").fill(query);
  await click(".find-result button");
  await el(".is-target mark").first().waitFor();
  if(bookmark) {
    await click('.is-target [title="Message actions"]');
    await page.getByRole("button",{name:"Bookmark message",exact:true}).click();
  }
  await el('.is-target [title="Remove bookmark"]').waitFor();
  await click('[title="Close results"]');
}

try {
  console.log(origin,browser.version());
  await fresh();
  for(const [platform,,files] of cases) {
    await save(platform,files);
    console.log(platform,"standalone saved offline");
  }
  assert.equal((await snapshot(page)).length,4);
  await page.context().close();
  await fresh();
  for(const [platform,query,,zip] of cases) {
    await save(platform,zip,platform!=="whatsapp");
    await inspect(query,true);
    console.log(platform,"ZIP, decoded image, gallery, search and bookmark passed offline");
  }
  const before=await snapshot(page);
  assert.equal(before.length,4);
  for (const [platform,,,,count,media] of cases) {
    const chat=before.find(c=>c.platform===platform);
    assert.equal(chat.count,count);
    assert.equal(chat.media.length,media);
    assert.equal(chat.bookmarks.length,1);
  }
  await storage();
  await el(".backup-dialog select").selectOption("root");
  const download=page.waitForEvent("download");
  await click(".backup-dialog .primary");
  const output=await download;
  assert.match(output.suggestedFilename(),/\.pastchats\.zip$/);
  const path=await output.path();
  await close();

  await fresh();
  await storage();
  await el(".restore-pick input").setInputFiles(path);
  await el(".restore-summary").waitFor();
  assert.deepEqual(await snapshot(page),[]);
  await click(".restore-summary .primary");
  await page.getByText(/Backup restored/).waitFor();
  await close();
  await page.reload();
  await el(".file-row").first().waitFor();
  assert.deepEqual(await snapshot(page),before);
  for (const [platform,query] of cases) {
    const chat=before.find(c=>c.platform===platform);
    await page.goto(origin+"/app/#"+platform);
    await click('.file-row [title="'+chat.name+'"]');
    await inspect(query,false);
    console.log(platform,"restored search, gallery and bookmark passed after offline reload");
  }
  assert.deepEqual(issues,[]);
  console.log("All four restored. Message and file hashes, import history and bookmarks match. No unexpected requests.");
} catch(error) {
  console.error(issues,await page?.locator("[role=alert]").allTextContents());
  throw error;
} finally {
  await browser.close();
}
