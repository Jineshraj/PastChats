// Offline, synthetic checks on the latest local staging build. See docs/backup.md.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { telegramZip } from "./telegram-fixture.mjs";
import { messengerZip } from "./messenger-fixture.mjs";
import { instagramZip } from "./instagram-fixture.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3188"},windowsHide:true});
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
  await p.goto("http://127.0.0.1:3188/app/");
  await el(".file-row").first().waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.reload();
  await el(".file-row").first().waitFor();

  const shot=async name=>{
    if (process.env.SNAPSHOTS) await p.screenshot({path:".cache/safety-"+name+".png"});
  };
  const fits=async selector=>{
    const delta=await el(selector).evaluate(e=>e.scrollWidth-e.clientWidth);
    assert.ok(delta<=1,selector+" overflow "+delta+" at "+p.viewportSize().width+"px");
  };
  const backup=async (kind,id)=>{
    if (kind==="Library") {
      await sidebar();
      await tap("aside > .tree-row");
    } else {
      await tap("header .actions-trigger");
      await button("Back up "+kind.toLowerCase()).tap();
    }
    await el(".backup-dialog select").waitFor();
    assert.equal(await el(".backup-dialog select").inputValue(),id);
    const label=kind==="Library"?"full library":"this "+kind.toLowerCase();
    assert.equal(await el(".backup-dialog .primary").innerText(),"Back up "+label);
    await fits(".backup-body");
    await shot(kind);
    const download=p.waitForEvent("download");
    await tap(".backup-dialog .primary");
    const saved=await download;
    assert.match(saved.suggestedFilename(),new RegExp("^PastChats-"+kind+"-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}[.]pastchats[.]zip$"));
    await saved.path();
    await back(".backup-dialog",p.url());
  };
  for (const [platform,width,file] of [
    ["WhatsApp",320,"tests/fixtures/ambiguous.txt"],
    ["Telegram",375,await zip(await telegramZip())],
    ["Messenger",360,await zip(await messengerZip())],
    ["Instagram",390,await zip(await instagramZip())]
  ]) {
    await size(width,568);
    await tap('.file-row [title="'+platform+'"]');
    await button("Import here").tap();
    await choose(file,platform);
    if (platform==="WhatsApp") {
      await el(".date-options select:focus").waitFor();
      await shot("date");
      await visible(".date-options select");
      assert.ok(await el(".import-dialog .primary").isDisabled());
      await el(".date-options select").selectOption("DMY");
      await el(".import-dialog .primary:enabled").waitFor();
    }
    await tap(".import-dialog .primary");
    await el(".chat-scroll article").first().waitFor();
    const id=p.url().split("#")[1];
    await backup("Library","root");
    await backup("Conversation",id);
    if(platform==="WhatsApp") {
      await tap("header .actions-trigger");
      await button("Import more messages").tap();
      for (const sender of ["Bob","Eve"]) {
        await choose({name:sender+".txt",mimeType:"text/plain",buffer:Buffer.from("31/12/2024, 10:00 - "+sender+": Earlier")},"WhatsApp");
        await button("Review merge").tap();
        await shot("merge");
        await fits("#merge-review");
        await visible("#merge-review input");
        assert.match(await el("#merge-review").innerText(),/No participant names match/);
        assert.equal(await button("Confirm merge").count(),0);
        await el("#merge-review input").check();
        await button("Confirm merge").waitFor();
      }
      const prose="Please call if you like (file attached)";
      const inline="The reference is <attached: notes> and the cost is $55.";
      const url="https://example.invalid/Article_(2025)";
      const incoming=["Ash: "+prose,"Bo: "+inline,"Lee: See ("+url+")."]
        .map((line,i)=>"31/12/2026, 10:0"+i+" - "+line).join("\n");
      await choose({name:"Different group.txt",mimeType:"text/plain",buffer:Buffer.from(incoming)},"WhatsApp");
      await button("Review merge").tap();
      await fits("#merge-review");
      const warning=await el("#merge-review").innerText();
      assert.match(warning,/2 shared · 0 saved only · 1 incoming only/);
      assert.match(warning,/export name differs/);
      assert.match(warning,/Different group.txt/);
      assert.equal(await button("Confirm merge").count(),0);
      await el("#merge-review input").check();
      await button("Confirm merge").tap();
      await el(".chat-status").getByText(/^5 messages/).first().waitFor();
      await p.getByText(prose,{exact:true}).waitFor();
      await p.getByText(inline,{exact:true}).waitFor();
      assert.equal(await el(".file-warning").count(),0);
      await el(".viewer-nav").getByRole("button",{name:"Links",exact:true}).tap();
      await el(".link-row").waitFor();
      assert.equal(await el(".link-row bdi").innerText(),url);
      await tap(".mobile-parent");
      await el(".chat-scroll").waitFor();
      console.log("Two shared senders, no overlap, retained WhatsApp prose and balanced gallery URL passed");
      assert.equal(p.url().split("#")[1],id);
    }
    await tap(".mobile-parent");
    await button("Import here").waitFor();
    await backup("Folder",platform.toLowerCase());
    if(platform==="WhatsApp") {
      await button("Import here").tap();
      await choose("tests/fixtures/Family.zip",platform);
      await button("Review files").tap();
      await shot("files");
      await fits("#file-review");
      await visible("#file-review input");
      await tap("#file-review summary");
      assert.match(await el("#file-review ul").innerText(),/duplicate.jpg/);
      assert.equal(await el(".stats > div:last-child strong").textContent(),"11");
      await p.getByLabel("Exclude unlinked files").check();
      assert.equal(await el(".stats > div:last-child strong").textContent(),"10");
      await tap(".import-dialog .primary");
      await el(".chat-scroll article").first().waitFor();
      await tap(".mobile-parent");
      await button("Import here").waitFor();
    }
    await tap(".mobile-parent");
    await button("How to export your chats").waitFor();
    console.log(platform,width,"offline import and three scoped backup downloads passed");
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  server.kill();
}
