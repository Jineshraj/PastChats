// Offline, synthetic checks on the latest local staging build. See docs/backup.md.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { telegramZip, multi } from "./telegram-fixture.mjs";
import { messengerZip } from "./messenger-fixture.mjs";
import { instagramZip } from "./instagram-fixture.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3187"},windowsHide:true});
const zip=async f=>({name:f.name,mimeType:"application/zip",buffer:Buffer.from(await f.arrayBuffer())});
let browser;
try {
  await once(server.stdout,"data");
  browser=await chromium.launch({channel:"chrome"});
  const context=await browser.newContext({hasTouch:true,isMobile:true,timezoneId:"Asia/Kolkata",viewport:{width:375,height:667}});
  const p=await context.newPage();
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(10000);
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
  const sidebar=()=>tap('header [title="Open sidebar"]');
  const choose=async (file,platform)=>{
    await el(".file-picker input").setInputFiles(file);
    if (platform!=="WhatsApp") {
      await tap(".pick-list input");
      await tap(".import-dialog .primary");
    }
    await el(".import-results").waitFor();
  };
  await p.goto("http://127.0.0.1:3187/app/");
  await el(".file-row").first().waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.reload();
  await el(".file-row").first().waitFor();
  const root=p.url();
  const shot=async name=>{
    if (process.env.SNAPSHOTS) await p.screenshot({path:".cache/polish-"+name+".png"});
  };
  const fits=async selector=>{
    const delta=await el(selector).evaluate(e=>e.scrollWidth-e.clientWidth);
    assert.ok(delta<=1,selector+" overflow "+delta+" at "+p.viewportSize().width+"px");
  };
  const checkTabs=async ()=>{
    for (const selector of [".chat-view",".viewer-nav",".viewer-nav nav",".chat-tools"]) await fits(selector);
    await visible(".health-button");
    for (const name of ["Media","Audio","Documents","Links","Chat"]) {
      const tab=el(".viewer-nav").getByRole("button",{name,exact:true});
      await tab.tap();
      assert.equal(await tab.getAttribute("aria-pressed"),"true");
      await fits(".viewer-nav nav");
    }
    await el(".chat-scroll article").first().waitFor();
    if (await el(".attachment").count()) {
      await el(".attachment img").first().waitFor();
      await el(".attachment img").first().evaluate(img=>img.decode());
    }
    // Give the virtualizer a chance to measure newly decoded images.
    await p.waitForFunction(()=>{
      const rows=Array.from(document.querySelectorAll(".message-row"),e=>e.getBoundingClientRect());
      return rows.every((r,i)=>!i || rows[i-1].bottom<=r.top+1);
    });
    await fits(".chat-scroll");
    assert.ok(await el(".message-row article").evaluateAll(items=>items.every(e=>e.scrollWidth<=e.clientWidth+1)),"message overflow");
  };
  await size(320,568);
  await p.emulateMedia({colorScheme:"dark"});
  await sidebar();
  await el(".rail-footer").getByText("Offline",{exact:true}).waitFor();
  await el('.rail-footer [data-offline="ready"]').waitFor();
  assert.equal(await el(".rail-footer a").count(),0);
  await back(".mobile-open",root);
  await tap('header [title="Bookmarks"]');
  await el(".finder").getByText(/three-dot menu and choose Bookmark message/).waitFor();
  await visible(".find-pages [role=status]");
  await shot("bookmarks");
  await back(".finder",root);
  await button("How to export your chats").tap();
  const guide=el(".export-help[open]");
  await guide.waitFor();
  assert.equal(await guide.locator("select option").count(),4);
  await guide.locator("select").selectOption("telegram");
  await guide.getByText(/result.json/).first().waitFor();
  await shot("dark-guide");
  await back(".export-help[open]",root);
  await p.emulateMedia({colorScheme:"light"});
  const telegram=structuredClone(multi);
  telegram.chats.list[0].messages[0]={id:101,type:"message",date_unixtime:"1743948000",from:"Alex",text:"Unix time"};
  const single={name:"Synthetic.txt",mimeType:"text/plain",buffer:Buffer.from("31/01/2026, 12:30 PM - Alex: Hello 🌻")};
  for(const [platform,width,file,stamp] of [
    ["WhatsApp",320,single,"31 Jan 2026, 12:30"],
    ["Telegram",375,await zip(await telegramZip(telegram)),"6 Apr 2025, 14:00:00 UTC"],
    ["Messenger",360,await zip(await messengerZip()),"5 May 2024, 23:00:00 UTC"],
    ["Instagram",390,await zip(await instagramZip()),"10 Mar 2024, 10:29:59 GMT+5:30"]
  ]) {
    await size(width,667);
    await tap('.file-row [title="'+platform+'"]');
    await button("Import here").waitFor();
    const folder=p.url();
    await button(platform+" export guide").tap();
    await guide.waitFor();
    assert.equal(await guide.locator(".guide-body").evaluate(e=>e.scrollTop),0);
    assert.equal(await guide.locator("select").inputValue(),platform.toLowerCase());
    assert.equal(await guide.locator("a").count(),0);
    await guide.getByText(/Import chat in My Archives or Import here/).waitFor();
    await fits(".guide-body");
    await shot(platform+"-guide");
    await size(640,320);
    await guide.getByText(/portable backups are unencrypted/).scrollIntoViewIfNeeded();
    await visible(".export-help [title=Close]");
    await back(".export-help[open]",folder);
    await size(width,667);
    await button("Import here").tap();
    await choose(file,platform);
    await tap(".import-dialog .primary");
    await el(".chat-scroll article").first().waitFor();
    const chat=p.url();
    assert.match(await el(".chat-status").innerText(),platform==="WhatsApp"?/1 message · Read-only/:/messages · Read-only/);
    await tap('[data-index="0"] [title="Message actions"]');
    await button("Share text").tap();
    const area=el(".share-dialog textarea");
    const original=await area.inputValue();
    assert.ok(original.length && !original.startsWith("["));
    await p.getByLabel("Timestamp",{exact:true}).check();
    assert.equal(await area.inputValue(),"["+stamp+"] "+original);
    await shot(platform+"-share");
    await back(".share-dialog[open]",chat);
    await checkTabs();
    await size(768,1024);
    const resize=el(".resizer");
    for(let i=0;i<21 && await resize.getAttribute("aria-valuenow")!=="420";i++) await resize.press("ArrowRight");
    assert.equal(await resize.getAttribute("aria-valuenow"),"420");
    await checkTabs();
    await shot(platform+"-tablet");
    for (const w of [820,900,901,960,961,980,1024,1061,1280]) {
      await size(w,900);
      await fits(".viewer-nav nav");
      await fits(".chat-tools");
    }
    await size(width,667);
    await tap(".mobile-parent");
    await button("Import here").waitFor();
    await tap(".mobile-parent");
    await button("How to export your chats").waitFor();
    console.log(platform,width,"offline guide, share, counts, mobile & tablet navigation passed");
  }
  await context.setOffline(false);
  await sidebar();
  await el('.rail-footer a[title="PastChats home"]').waitFor();
  await back(".mobile-open",p.url());
  await button("How to export your chats").tap();
  await guide.locator('a[target="_blank"]').waitFor();
  await tap(".export-help [title=Close]");
  await guide.waitFor({state:"hidden"});
  for(const [platform,width] of [["WhatsApp",320],["Telegram",375],["Messenger",360],["Instagram",390]]) {
    const id=platform.toLowerCase();
    await size(width,667);
    await p.goto(new URL("/guides/"+id+"/",root).href);
    await tap('nav a[href="#import"]');
    await visible("#import");
    await visible(".guide-bar .btn");
    await shot(platform+"-public");
    await tap(".guide-bar .btn");
    await button("Import here").waitFor();
    await p.getByRole("heading",{name:platform,exact:true}).waitFor();
    assert.equal(new URL(p.url()).hash,"#"+id);
  }
  console.log("All four mobile public guides returned to the correct platform");
  assert.deepEqual(errors,[]);
  console.log("Offline reload, bookmarks and website links on reconnect passed");
} finally {
  await browser?.close();
  server.kill();
}
