// Offline, synthetic checks on the latest local staging build. See docs/backup.md.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { telegramZip } from "./telegram-fixture.mjs";
import { messengerZip } from "./messenger-fixture.mjs";
import { instagramZip } from "./instagram-fixture.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3189"},windowsHide:true});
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
      (u.origin!=="http://127.0.0.1:3189" || u.search || r.method()!=="GET" || r.postData())) errors.push("Unexpected request");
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
  const back=async (q,url)=>{
    await p.goBack();
    await el(q).waitFor({state:"hidden"});
    assert.equal(p.url(),url);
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
  await p.goto("http://127.0.0.1:3189/app/");
  await el(".file-row").first().waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.reload();
  const shot=async name=>{
    if (process.env.SNAPSHOTS) await p.screenshot({path:".cache/nav-"+name+".png"});
  };
  const fits=async q=>assert.ok(await el(q).evaluate(e=>e.scrollWidth<=e.clientWidth+1),q+" overflows");
  const settled=()=>p.waitForFunction(()=>!history.state?.pastChatsOverlay);
  const search=async query=>{
    await tap("header .find-open");
    await el(".find-query input").fill(query);
    await el(".find-result").first().waitFor();
  };
  const visit=async ()=>{
    await tap(".find-result button");
    await el(".is-target article:focus").waitFor();
  };
  await size(320,568);
  await visible(".welcome-actions .btn");
  await visible(".welcome-actions .preview button");
  await shot("home");
  await button("Restore backup").tap();
  await el(".restore-pick input:focus").waitFor();
  await back(".backup-dialog",p.url());
  for (const [platform,width,file,query,stamp] of [
    ["WhatsApp",320,"tests/fixtures/Android.zip","Hello",/31 Jan 2026/],
    ["Telegram",375,await zip(await telegramZip()),"മലയാളം",/5 Apr 2025/],
    ["Messenger",360,await zip(await messengerZip()),"café",/2024, .* UTC/],
    ["Instagram",390,await zip(await instagramZip()),"മലയാളം",/2024, /]
  ]) {
    await size(width,568);
    await tap('.file-row [title="'+platform+'"]');
    await button("Create new").tap();
    await button("New conversation").tap();
    await el("[name=name]").fill("Test "+platform);
    await tap("dialog .primary");
    await el(".empty-chat").waitFor();
    assert.ok(await el("header .find-open").isDisabled());
    await tap(".empty-chat .primary");
    await choose(file,platform);
    await tap(".import-results > details:not(.date-options) summary");
    assert.match(await el(".samples").innerText(),stamp);
    await tap(".import-dialog .primary");
    await el(".chat-scroll article").first().waitFor();
    const chat=p.url();
    await tap("header .actions-trigger");
    await button("Rename").tap();
    await button("Cancel").click();
    await el("header .actions-trigger:focus").waitFor();
    await settled();
    await tap(".focus-toggle");
    await back(".reading",chat);
    await search(query);
    assert.match(await el(".find-result small").first().innerText(),stamp);
    if(platform==="Telegram") await el(".find-result .bold mark").waitFor();
    await visit();
    await el(".is-target mark").first().waitFor();
    if(platform==="Telegram") await el(".is-target .bold mark").waitFor();
    await tap(".is-target .actions-trigger");
    assert.match(await el(".action-sheet[open] .full-sender").innerText(),stamp);
    await button("Select message").tap();
    await el(".selection-tools").waitFor();
    for(const [w,h] of [[320,290],[568,320],[768,340],[844,390],[915,412]]) {
      await size(w,h);
      await shot("test-"+platform+"-"+w);
      await visible(".chat-status button:first-child");
      await visible(".chat-status button:last-child");
      await visible(".selection-tools .btn");
      await fits(".chat-view");
      assert.ok(await el(".chat-scroll").evaluate(e=>e.clientHeight)>=60);
    }
    await size(568,290);
    await el(".selection-tools").getByText("Share",{exact:true}).tap();
    await visible(".share-actions .primary");
    await visible(".share-actions button:first-child");
    await fits(".share-dialog");
    if (platform==="WhatsApp") await shot("short-share");
    await back(".share-dialog[open]",chat);
    await size(540,310);
    await shot("landscape-"+platform);
    await fits(".viewer-nav nav");
    await fits(".chat-tools");
    await fits(".chat-view");
    const height=await el(".chat-scroll").evaluate(e=>e.clientHeight);
    assert.ok(height>=112,platform+" "+height);
    await visible(".focus-toggle");
    await visible(".selection-tools .btn");
    await size(width,568);
    await tab("Media");
    await el(".gallery-card").first().waitFor();
    await back(".gallery-scroll",chat);
    await el(".selection-tools").waitFor();
    await back(".selection-tools",chat);
    await tab("Media");
    await tap(".gallery-source button");
    await el(".is-target article:focus").waitFor();
    assert.equal(await el(".find-strip").count(),0);
    await settled();
    await tab("Documents");
    await el(".gallery-scroll").waitFor();
    await tap(".mobile-parent");
    await el(".chat-scroll").waitFor();
    assert.equal(p.url(),chat);
    if (platform==="Telegram") {
      await search("example.invalid/page");
      await el(".find-result .link-match mark").waitFor();
      await visit();
      await el(".is-target .link-match mark").waitFor();
      await tap('[title="Close results"]');
      await tap("header .find-open");
      await tap(".find-options button");
      await el(".find-filters select").last().selectOption("audio");
      await el(".find-result").getByText("Voice message").waitFor();
      await button("Show results").tap();
      await el(".find-chips button").waitFor();
      await shot("voice");
      await tap(".find-chips button");
      assert.equal(await el(".find-chips").count(),0);
      await tap('.finder [title="Close"]');
    }
    await settled();
    await tap(".mobile-parent");
    await button("Import here").waitFor();
    await tap(".mobile-parent");
    await button("How to export your chats").waitFor();
    console.log(platform,width,"Back, selection, source jump, timestamps, focus and landscape",height);
  }
  await size(320,568);
  await tap('.file-row [title="WhatsApp"]');
  await button("Import here").tap();
  const sender="Emojis 🌻 "+"മലയാളം ".repeat(10)+"Alex";
  const text=Array.from({length:75},(_,i)=>"31/03/2026, 09:00 - "+sender+": Visit https://example.invalid/"+i).join("\n");
  await choose({name:"Many.txt",mimeType:"text/plain",buffer:Buffer.from(text)},"WhatsApp");
  await tap(".import-dialog .primary");
  await el(".chat-scroll article").first().waitFor();
  await tab("Links");
  await tap(".gallery-foot button");
  await el(".gallery-head").getByText(/Page 2 of 2/).waitFor();
  await el(".gallery-card").nth(15).waitFor();
  const scroll=el(".gallery-scroll");
  const top=()=>scroll.evaluate(e=>e.scrollTop);
  assert.equal(await top(),0);
  await el(".gallery-source button").nth(15).scrollIntoViewIfNeeded();
  const before=await top();
  assert.ok(before>500);
  await el(".gallery-source button").nth(15).tap();
  await el('.is-target[data-index="63"] article:focus').waitFor();
  await tab("Links");
  await el(".gallery-card").nth(15).waitFor();
  assert.ok(Math.abs(await top()-before)<3,"gallery scroll changed after source jump");
  await tap(".mobile-parent");
  await el(".chat-scroll").waitFor();
  await settled();
  await tap(".mobile-parent");
  await tap('.file-row [title="Many"]');
  await tab("Links");
  await el(".gallery-card").nth(15).waitFor();
  assert.ok(Math.abs(await top()-before)<3,"gallery scroll changed after reopening conversation");
  await tap(".gallery-foot button");
  await el(".gallery-head").getByText(/Page 1 of 2/).waitFor();
  await tab("Chat");
  await search("Visit");
  for(const [w,h] of [[320,568],[568,320],[320,300]]) {
    await size(w,h);
    await tap(".find-options button");
    await el(".find-filters select").last().selectOption("link");
    await fits(".find-filters");
    await button("Show results").tap();
    await el(".find-result").first().waitFor();
    await visible(".find-chips button");
    await fits(".finder");
    await shot("filters-"+w+"-"+h);
    const room=await el(".find-result").first().evaluate(e=>{
      const r=e.getBoundingClientRect();
      return Math.floor(e.closest("dialog").getBoundingClientRect().bottom-r.bottom);
    });
    assert.ok(room>=0,"First result extends past the dialog at "+w+" × "+h);
    console.log(w,h,"first result fits with",room,"px remaining");
    await visible(".find-result button");
    await tap(".find-chips button");
    await el(".find-result").first().waitFor();
  }
  await visit();
  await tap(".is-target .actions-trigger");
  await button("Bookmark message").tap();
  await tap(".is-target .actions-trigger");
  await button("Select message").tap();
  await size(320,568);
  await el(".selection-tools").waitFor();
  const name=el(".is-target .sender");
  assert.ok(await name.evaluate(e=>e.clientHeight<=2*parseFloat(getComputedStyle(e).lineHeight)+1));
  await fits(".is-target article");
  await shot("sender");
  await tap(".is-target .actions-trigger");
  assert.equal(await el(".action-sheet[open] .full-sender bdi").textContent(),sender);
  await back(".action-sheet[open]",p.url());
  await el(".selection-tools").waitFor();
  await back(".selection-tools",p.url());
  await el(".chat-scroll").waitFor();
  assert.deepEqual(errors,[]);
  console.log("Gallery cursor and scroll, filters, long sender, layered Back and offline request checks passed");
} finally {
  await browser?.close();
  server.kill();
}
