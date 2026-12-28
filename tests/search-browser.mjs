// Optional, isolated production test. See docs/search.md for the Playwright setup.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const origin = "http://127.0.0.1:3129";
const server = spawn(process.execPath,["scripts/preview.mjs"],{
  env:{...process.env,PORT:"3129"},windowsHide:true,stdio:["ignore","pipe","inherit"]
});
const ready = Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>false)]);
let browser, page;
const issues = [];
try {
  assert.ok(await ready,"Preview failed to start");
  browser = await chromium.launch({channel:"chrome",headless:true});
  console.log("Chrome",browser.version());
  const ctx = await browser.newContext({permissions:["clipboard-read","clipboard-write"],hasTouch:true});
  page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror",error=>issues.push(error.message));
  ctx.on("request",r=>{
    const url = new URL(r.url());
    if (url.protocol==="blob:" || url.protocol==="data:") return;
    if (url.origin!==origin || url.search || r.method()!=="GET" || r.postData() ||
        !/^\/(?:app\/(?:sw\.js|manifest\.webmanifest|icon-\d+\.png|(?:import|search|backup)-worker\.js)?|_next\/static\/[\w./~-]+|archive\.svg)$/.test(url.pathname)) issues.push(r.url());
  });
  const el = s=>page.locator(s);
  const click = s=>el(s).first().click();
  const title = s=>click('[title="'+s+'"]');
  const find = async text=>{
    await title("Search messages");
    await el(".find-query input").fill(text);
  };
  const count = async n=>{
    const status = n.toLocaleString("en-US")+(n===1?" message":" messages");
    await page.waitForFunction(status=>document.querySelector(".find-pages span")?.textContent===status,status,{timeout:60000});
  };
  async function load(file) {
    await click('.rail-actions button');
    await el('input[type=file]').setInputFiles(file);
    if (file==="tests/fixtures/Family.zip") await page.getByLabel("Keep unlinked files").check();
    await click(".import-dialog .primary");
    await el(".chat-scroll article").first().waitFor({timeout:90000});
  }
  async function folder(name) {
    await click('[title="Create new"]');
    await page.getByRole("button",{name:"New folder",exact:true}).click();
    await el('input[name=name]').fill(name);
    await click("dialog .primary");
    await page.getByRole("heading",{name,exact:true}).waitFor();
  }
  await page.goto(origin+"/app/");
  await click(".file-row button");
  await folder("Synthetic");
  await folder("Nested");
  await load("tests/fixtures/android.txt");
  await find("നമസ്കാരം");
  await count(1);
  await click(".find-result button");
  await el(".is-target mark").waitFor();
  assert.equal(await el(".is-target mark").first().textContent(),"നമസ്കാരം");
  await click('.is-target [title="Message actions"]');
  await page.getByRole("button",{name:"Bookmark message",exact:true}).click();
  await el('.is-target [title="Remove bookmark"]').waitFor();
  await title("Close results");
  await title("Jump to date");
  await el(".jump-dialog input").fill("2025-06-19");
  await click(".jump-dialog .primary");
  await el('.is-target[data-index="4"]').waitFor();
  await title("Close results");
  await find("meet");
  await count(2);
  await click(".find-options button");
  await el(".find-filters select").first().selectOption("Alex");
  await el(".find-filters input").first().fill("2025-06-19");
  await count(1);
  await click(".find-result button");
  await el('.is-target[data-index="4"]').waitFor();
  assert.equal(await el(".message-row mark").count(),1);
  await title("Close results");
  await click('.crumbs [title="WhatsApp"]');
  await load("tests/fixtures/Family.zip");
  await find("");
  await click(".find-options button");
  await el(".find-filters select").last().selectOption("audio");
  await count(1);
  await click(".find-result button");
  await el(".is-target audio").waitFor();
  await title("Close results");
  await click('.rail [title="Synthetic"]');
  await find("🌻");
  await count(1);
  await el(".find-options select").selectOption("root");
  await count(2);
  await click(".find-result button");
  const active = page.url();
  await title("Next match");
  await page.waitForURL(url=>url.href!==active);
  await el(".is-target mark").first().waitFor();
  await title("Previous match");
  await page.waitForURL(active);
  await title("Close results");
  console.log("TXT, ZIP, recursive scopes, filters, date and cross-chat navigation passed");

  await click('.crumbs [title="WhatsApp"]');
  const n = 105000;
  const data = Array.from({length:n},(_,i)=>"23/09/2025, 14:20 - "+(i%2?"Alex":"മീര")+": Synthetic message "+(i+1)+" 🌻\n").join("");
  await load({name:"stress.txt",mimeType:"text/plain",buffer:Buffer.from(data)});
  await title("Search messages");
  for (const [text,hits] of [["105000",1],["message",n],["🌻",n],["message 99999",1]]) {
    const start = performance.now();
    await el(".find-query input").fill(text);
    await count(hits);
    await el(".find-result button").first().waitFor();
    console.log(text, Math.round(performance.now()-start),"ms");
  }
  await click(".find-result button");
  await el('.is-target[data-index="99998"] mark').waitFor();
  await page.waitForFunction(()=>{
    const rect = document.querySelector(".is-target mark")?.getBoundingClientRect();
    return rect && rect.y>100 && rect.bottom<innerHeight;
  });
  await click('.is-target [title="Message actions"]');
  await page.getByRole("button",{name:"Select message",exact:true}).click();
  await title("First message");
  await click('[data-index="0"] [title="Select message"]');
  await click(".selection-tools > button");
  await el(".selection-tools > [role=status]").waitFor();
  const clipboard = ()=>page.evaluate(async ()=>(await navigator.clipboard.readText()).replaceAll("\r\n","\n"));
  assert.equal(await clipboard(),"Synthetic message 1 🌻\n\nSynthetic message 99999 🌻");
  await click(".selection-tools > button:nth-of-type(2)");
  await el(".share-dialog input").first().check();
  await el(".share-dialog input").last().check();
  const preview = await el(".share-dialog textarea").inputValue();
  assert.ok(preview.startsWith("[23 Sept 2025, 14:20] മീര: Synthetic message 1"));
  await page.evaluate(()=>Object.defineProperty(navigator,"share",{value:undefined,configurable:true}));
  await click(".share-dialog .primary");
  await page.getByText("Sharing unavailable. Copied to clipboard.",{exact:true}).last().waitFor();
  assert.equal(await clipboard(),preview);
  await page.evaluate(()=>{
    Object.defineProperty(navigator,"share",{value:async payload=>{window.testPayload=payload;}});
    Object.defineProperty(navigator,"canShare",{value:()=>true});
  });
  await click(".share-dialog .primary");
  assert.deepEqual(await page.evaluate(()=>window.testPayload),{text:preview});
  await click('.share-dialog [title="Close"]');
  console.log("Long jump, offscreen selection, copy and text-only sharing passed");

  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.setViewportSize({width:360,height:740});
  await ctx.setOffline(true);
  await page.reload();
  await el('header [title="Bookmarks"]').tap();
  await count(1);
  await el(".find-result button").first().tap();
  await el('.is-target [title="Remove bookmark"]').waitFor();
  await title("Close results");
  await find("👨‍👩‍👧‍👦");
  await count(1);
  await el(".find-options button").first().tap();
  if (process.env.SNAPSHOTS) await page.screenshot({path:".cache/browser-check/filters.png"});
  for (const selector of [".finder",".find-head",".find-filters",".find-list","header",".chat-tools",".chat-scroll"]) {
    assert.ok(await el(selector).evaluate(e=>e.scrollWidth<=e.clientWidth+1),selector+" overflows");
  }
  await el(".find-result button").first().tap();
  await el(".is-target mark").waitFor();
  await el('.is-target [title="Message actions"]').tap();
  await page.getByRole("button",{name:"Select message",exact:true}).tap();
  if (process.env.SNAPSHOTS) await page.screenshot({path:".cache/browser-check/selected.png"});
  await el(".selection-tools > button:nth-of-type(2)").tap();
  assert.equal(await el(".share-dialog textarea").inputValue(),"Perfect! 👨‍👩‍👧‍👦");
  await click('.share-dialog [title="Close"]');
  await el('header [title="Bookmarks"]').tap();
  await el('.find-result [title="Remove bookmark"]').tap();
  await page.getByText(/No bookmarks yet/).waitFor();
  await click('.finder [title="Close"]');
  await page.setViewportSize({width:320,height:568});
  await page.emulateMedia({colorScheme:"dark"});
  assert.ok(await el(".viewer-nav nav button").evaluateAll(buttons=>buttons.every(b=>b.offsetHeight<50)),
    "Mobile gallery tabs should stay on one line");
  await find("meet");
  await count(2);
  await el(".find-result button").first().tap();
  await title("Next match");
  await el('.is-target[data-index="4"] mark').waitFor();
  await title("Previous match");
  await el('.is-target[data-index="2"] mark').waitFor();
  for (const selector of [".find-strip",".selection-tools",".chat-tools","header",".chat-scroll"]) {
    assert.ok(await el(selector).evaluate(e=>e.scrollWidth<=e.clientWidth+1),selector+" overflows");
  }
  assert.ok(!page.url().includes("meet"));
  assert.deepEqual(issues,[]);
  console.log("Offline reload, 360px and 320px touch, dark mode, persistent bookmarks and request checks passed");
} catch(error) {
  if (page) console.log(issues, (await page.locator("body").innerText()).slice(0,1000));
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
