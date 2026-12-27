// Offline, synthetic checks on the latest local staging build. See docs/backup.md.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { telegramZip } from "./telegram-fixture.mjs";
import { messengerZip } from "./messenger-fixture.mjs";
import { instagramZip } from "./instagram-fixture.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3184"},windowsHide:true});
const zip=async f=>({name:f.name,mimeType:"application/zip",buffer:Buffer.from(await f.arrayBuffer())});
let browser;
try {
  await once(server.stdout,"data");
  browser=await chromium.launch({channel:"chrome"});
  const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:375,height:667}});
  const p=await context.newPage();
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(6500);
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
  await p.goto("http://127.0.0.1:3184/app/");
  await el(".file-row").first().waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await context.setOffline(true);
  for(const [platform,width,file,query] of [
    ["WhatsApp",320,"tests/fixtures/Android.zip","Hello"],
    ["Telegram",375,await zip(await telegramZip()),"Line one"],
    ["Messenger",360,await zip(await messengerZip()),"café"],
    ["Instagram",390,await zip(await instagramZip()),"മലയാളം"]
  ]) {
    await size(width,667);
    await tap('.file-row [title="'+platform+'"]');
    await button("Import here").waitFor();
    const folder=p.url();
    await button("Create new").tap();
    await button("New conversation").tap();
    await el("[name=name]").fill("Local test");
    await tap("dialog .primary");
    await el(".empty-chat").waitFor();
    const chat=p.url();
    await sidebar();
    await el(".mobile-open").waitFor();
    await back(".mobile-open",chat);
    await tap(".empty-chat .primary");
    await button("Import as a new conversation").tap();
    assert.equal(await el(".import-body").getByText(/Import into/).count(),0);
    await back(".import-dialog",chat);
    await sidebar();
    await tap(".rail-actions button");
    await el(".import-body").getByText(platform+" / Local test",{exact:true}).waitFor();
    await choose(file,platform);
    await tap(".import-dialog .primary");
    await el(".chat-scroll article").first().waitFor();
    assert.equal(p.url(),chat);
    const media=el("article:has(.attachment)").filter({has:el(".message-text:empty")}).first();
    await media.locator(".actions-trigger").tap();
    await el(".action-sheet[open]").getByText(/No message text/).waitFor();
    assert.equal(await button("Share text").count(),0);
    await back(".action-sheet[open]",chat);
    await tap("header .find-open");
    await el(".find-query input").fill(query);
    await tap(".find-result button");
    await el(".is-target mark").first().waitFor();
    await tap(".is-target .actions-trigger");
    await button("Select message").tap();
    for (const tab of ["Media","Audio","Documents","Links","Chat"]) {
      await el(".viewer-nav").getByRole("button",{name:tab,exact:true}).tap();
    }
    await el(".selection-tools").getByText("1 selected").waitFor();
    await size(640,320);
    if (await el(".chat-warnings").count()) await tap(".chat-warnings summary");
    await el(".is-selected article").waitFor();
    const height=await el(".chat-scroll").evaluate(e=>e.clientHeight);
    if (process.env.SNAPSHOTS) await p.screenshot({path:".cache/landscape-"+platform+".png"});
    assert.ok(height>=115,platform+" left "+height+"px to read");
    await visible(".focus-toggle");
    await visible(".chat-status button");
    await visible(".selection-tools .btn");
    assert.ok(await el(".chat-view").evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await size(width,667);
    await el(".selection-tools").getByText("Share",{exact:true}).tap();
    assert.ok((await el(".share-dialog textarea").inputValue()).trim());
    await back(".share-dialog[open]",chat);
    await tap('[title="Clear selection"]');
    await tap('[title="Close results"]');
    if(platform==="WhatsApp"){
      await tap("header .actions-trigger");
      await button("Import more messages").tap();
      await choose(file,platform);
      await el(".import-footer").getByText(/possible duplicates/).waitFor();
      assert.equal(await el(".import-dialog .check input:checked").count(),0);
      await button("Confirm merge").tap();
      await el(".import-dialog").waitFor({state:"detached"});
      await el(".chat-status").getByText(/4 messages/).waitFor();
      assert.equal(p.url(),chat);
    }
    await tap(".mobile-parent");
    await button("Import here").waitFor();
    assert.equal(p.url(),folder);
    assert.equal(await el(".file-row").count(),1);
    await button("Import here").tap();
    await choose(file,platform);
    await el(".import-footer").getByText(/duplicate chats/).waitFor();
    await back(".import-dialog",folder);
    await tap(".mobile-parent");
    await el(".file-row [title=WhatsApp]").waitFor();
    console.log(platform,"Back, contextual import, selection, text actions, repeat warning and landscape",height+"px");
  }
  await size(320,568);
  await tap("main .compact-action.btn.mt-3");
  const restore=el(".restore-pick input");
  await restore.setInputFiles({name:"broken.pastchats.zip",mimeType:"application/zip",buffer:Buffer.from("bad")});
  await visible(".backup-feedback [role=alert]");
  const download=p.waitForEvent("download");
  await tap(".backup-dialog .primary");
  const file=await download;
  await visible(".backup-feedback [role=status]");
  await restore.setInputFiles(await file.path());
  await tap(".restore-summary .primary");
  await p.getByText(/Backup restored/).waitFor();
  await visible(".backup-feedback [role=status]");
  await back(".backup-dialog",p.url());
  assert.deepEqual(errors,[]);
  console.log("Visible mobile backup, restore and error feedback passed offline");
} finally {
  await browser?.close();
  server.kill();
}
