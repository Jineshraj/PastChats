// Offline, synthetic checks on the latest local staging build. See docs/backup.md.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { telegramZip, single } from "./telegram-fixture.mjs";
import { messengerZip } from "./messenger-fixture.mjs";
import { instagramZip } from "./instagram-fixture.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3185"},windowsHide:true});
const zip=async f=>({name:f.name,mimeType:"application/zip",buffer:Buffer.from(await f.arrayBuffer())});
let browser;
try {
  await once(server.stdout,"data");
  browser=await chromium.launch({channel:"chrome"});
  const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:375,height:667}});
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
      const dialog=e.closest("dialog")?.getBoundingClientRect();
      return rect.top>=(dialog?.top ?? 0) && rect.bottom<=(dialog?.bottom ?? innerHeight) &&
        e.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
    }),q+" is clipped or obscured");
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
  await p.goto("http://127.0.0.1:3185/app/");
  await el(".file-row").first().waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await context.setOffline(true);
  const closeBackup=()=>tap('.backup-dialog [title="Close"]');
  const screenshot=async name=>{
    if (process.env.SNAPSHOTS) await p.screenshot({path:".cache/library-"+name+".png"});
  };
  const checkWidth=async q=>assert.ok(await el(q).first().evaluate(e=>e.scrollWidth<=e.clientWidth+1),q+" overflows");
  const primary=".import-dialog .primary";
  const folderSelect=p.getByLabel("Destination folder");
  const title=p.getByLabel("Conversation name");
  const create=async(kind,name)=>{
    await button("Create new").tap();
    await button("New "+kind).tap();
    await el("[name=name]").fill(name);
  };
  const rowActions=()=>tap(".file-row .actions-trigger");
  const backUp=async(kind,id)=>{
    await rowActions();
    await button("Back up "+kind).tap();
    await el(".backup-dialog select").waitFor();
    assert.equal(await el(".backup-dialog select").inputValue(),id);
    await visible(".backup-dialog .primary");
    await visible(".restore-pick");
    await checkWidth(".backup-body");
  };
  const telegram=await zip(await telegramZip());
  for(const [platform,width,file] of [
    ["WhatsApp",320,"tests/fixtures/Android.zip"],
    ["Telegram",375,telegram],
    ["Messenger",360,await zip(await messengerZip())],
    ["Instagram",390,await zip(await instagramZip())]
  ]) {
    await size(width,568);
    await tap('.file-row [title="'+platform+'"]');
    await create("folder","Weekend");
    await tap("dialog .primary");
    await p.getByRole("heading",{name:"Weekend"}).waitFor();
    const folderId=p.url().split("#")[1];
    const path=platform+" / Weekend";
    if (platform==="WhatsApp") {
      await button("Import here").tap();
      await choose(telegram,"Telegram");
      assert.ok(await el(primary).isDisabled());
      await visible(".destination");
      await button("Choose a Telegram folder").tap();
      assert.ok(await folderSelect.evaluate(e=>document.activeElement===e));
      await folderSelect.selectOption("telegram");
      assert.ok(await el(primary).isEnabled());
      assert.equal(await folderSelect.evaluate(e=>e.selectedOptions[0].text),"Telegram");
      assert.equal(await el(".destination").count(),0);
      await button("Cancel").tap();
    }
    await button("Import here").tap();
    await choose(file,platform);
    assert.equal(await folderSelect.inputValue(),folderId);
    assert.equal(await folderSelect.evaluate(e=>e.selectedOptions[0].text),path);
    assert.equal(await el(".destination").count(),0);
    await visible(primary);
    await checkWidth(".import-body");
    const name=await title.inputValue();
    await tap(primary);
    await el(".chat-scroll article").first().waitFor();
    const chatId=p.url().split("#")[1];
    await tap(".mobile-parent");
    await el(".chat-label").waitFor();
    assert.match(await el(".chat-label").innerText(),/[1-9]\d* messages?/);
    await rowActions();
    await button("Add to favorites").tap();
    await el(".file-name svg").waitFor();
    await sidebar();
    for (const section of ["Favorites","Recent"]) {
      const entry=el(".rail details").filter({hasText:section}).locator('[title="'+name+'"]');
      assert.equal(await entry.locator("small").last().innerText(),platform);
    }
    await tap('.rail [title="Close sidebar"]');
    await backUp("conversation",chatId);
    await screenshot("backup-"+platform);
    if (platform==="WhatsApp") {
      const download=p.waitForEvent("download");
      await tap(".backup-dialog .primary");
      const backup=await download;
      await el(".restore-pick input").setInputFiles(await backup.path());
      await el(".restore-summary").waitFor();
      assert.match(await el(".restore-summary").innerText(),/1 chat · 2 messages/);
    }
    await closeBackup();
    await create("conversation",name);
    await p.getByText(/Both will be kept/).waitFor();
    await button("Cancel").tap();
    await button("Import here").tap();
    await choose(file,platform);
    await button("Keep both").waitFor();
    await title.fill("Distinct");
    await el(".import-footer").getByText(/duplicate chats/).waitFor();
    await title.fill(name);
    await title.blur();
    await screenshot("preview-"+platform);
    await size(640,320);
    await screenshot("wide-"+platform);
    assert.equal(await folderSelect.evaluate(e=>e.selectedOptions[0].text),path);
    await visible(primary);
    await size(width,568);
    await button("Keep both").tap();
    await el(".chat-scroll article").first().waitFor();
    assert.notEqual(p.url().split("#")[1],chatId);
    await tap(".mobile-parent");
    await el(".file-row").nth(1).waitFor();
    const numbers=await el(".file-name small").allTextContents();
    assert.deepEqual([...numbers].sort(),["1 of 2","2 of 2"]);
    await checkWidth(".file-table");
    await screenshot("list-"+platform);
    await rowActions();
    await button("Delete").tap();
    await el("dialog .danger").waitFor();
    assert.ok((await el("dialog form").innerText()).includes(path+" / "+name+" · "+numbers[0]));
    await button("Cancel").tap();
    await tap(".mobile-parent");
    await el(".file-label").getByText("2 items").waitFor();
    await backUp("folder",folderId);
    await closeBackup();
    await tap(".mobile-parent");
    const recent=el(".listing").last().locator(".chat-label").first();
    await recent.waitFor();
    assert.ok((await recent.innerText()).includes(platform));
    console.log(platform,width,"touch import, destination, counts, favorites, copies, delete review and backup scopes passed");
  }

  await size(320,568);
  await tap('.file-row [title="Telegram"]');
  await button("Import here").tap();
  const list=Array.from({length:55},(_,i)=>({...single,id:100+i,name:i===54?"Sample 0":"Sample "+i}));
  await el(".file-picker input").setInputFiles({name:"result.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({chats:{list}}))});
  await tap(".pick-list input");
  await button("Next").tap();
  await p.getByText("1 selected outside this view").waitFor();
  await el(".pick-list input").last().tap();
  await el(".chat-picker input[type=search]").fill("Sample 13");
  await p.getByText("2 selected outside this view").waitFor();
  await button("Review selected").tap();
  assert.equal(await el(".pick-list input:checked").count(),2);
  await checkWidth(".import-body");
  await screenshot("review");
  await tap(primary);
  await p.getByText(/Some names repeat/).waitFor();
  await button("Change selection").tap();
  await button("Review selected").tap();
  await tap(".pick-list input");
  assert.equal(await el(".pick-list input:checked").count(),1);
  await button("Back to list").tap();
  await button("Clear").tap();
  assert.ok(await el(primary).isDisabled());
  await button("Cancel").tap();
  await size(1280,800);
  await el(".rail select").selectOption("dark");
  await tap(".file-row [title=Weekend]");
  await el(".chat-label").first().waitFor();
  await checkWidth(".file-table");
  await screenshot("desktop");
  await tap("header .find-open");
  await el(".find-query input").fill("Line one");
  await el(".find-result").nth(1).waitFor();
  const labels=await el(".find-result .result-origin bdi:first-child").allTextContents();
  assert.ok(await el(".find-result .result-origin bdi:first-child").evaluateAll(names=>
    names.every(n=>n.scrollWidth<=n.clientWidth+1 && n.scrollHeight<=n.clientHeight+1)));
  assert.deepEqual(labels.sort(),["Telegram / Weekend / Notes 🌻 · 1 of 2","Telegram / Weekend / Notes 🌻 · 2 of 2"]);
  await tap('.finder [title="Close"]');
  await tap(".file-row button.grow");
  await el(".chat-scroll").waitFor();
  const id=p.url().split("#")[1];
  await tap('.crumbs [title="Weekend"]');
  await backUp("conversation",id);
  await closeBackup();
  assert.deepEqual(errors,[]);
  console.log("Cross-platform correction, scoped ZIP verification, paginated selection, batch conflict and desktop dark mode passed offline");
} finally {
  await browser?.close();
  server.kill();
}
