// Offline, synthetic checks on the latest local staging build. See docs/backup.md.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3191"},windowsHide:true});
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
      (u.origin!=="http://127.0.0.1:3191" || u.search || r.method()!=="GET" || r.postData())) errors.push("Unexpected request");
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
  const choose=async file=>{
    await el(".file-picker input").setInputFiles(file);
    await el(".import-results").waitFor();
  };
  await p.goto("http://127.0.0.1:3191/app/");
  await el(".file-row").first().waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.reload();
  const settled=()=>p.waitForFunction(()=>!history.state?.pastChatsOverlay);
  const folder=()=>button("Import here").waitFor();
  const showHome=()=>button("How to export your chats").waitFor();
  const search=async value=>{
    await tap("header .find-open");
    await el(".find-query input").fill(value);
  };
  await size(320,568);
  await tap('.file-row [title="WhatsApp"]');
  await button("Import here").tap();
  const txt=text=>({name:"Synthetic.txt",mimeType:"text/plain",buffer:Buffer.from(text)});
  await size(320,290);
  await choose(txt("Invalid export with no timestamps"));
  await visible(".import-warnings p:first-child");
  await visible(".import-footer [role=alert]");
  assert.ok(await el(".import-footer .primary").isDisabled());
  await size(320,568);
  await choose(txt(Array.from({length:80},(_,i)=>"31/01/2026, 12:30 - മായ: line "+i).join("\n")));
  await tap(".import-dialog .primary");
  await el(".chat-scroll article").first().waitFor();
  const chat=p.url();
  await tap('.crumbs [title="Synthetic"]');
  assert.match(await el(".entry-details").innerText(),/WhatsApp \/ Synthetic/);
  await back(".entry-details",chat);
  await tap('[title="Jump to date"]');
  await el(".jump-dialog input").fill("2025-01-01");
  assert.match(await el(".jump-dialog").innerText(),/2026-01-31/);
  await visible(".jump-dialog [role=status]");
  assert.ok(await el(".jump-dialog .primary").isDisabled());
  await back(".jump-dialog",chat);
  await search("മായ");
  await tap(".sender-match");
  await el(".find-result").first().waitFor();
  await el(".find-query input").fill("line");
  await tap('.find-pages [title="Next page"]');
  // Emulate a keyboard overlay without changing the layout viewport.
  await p.evaluate(()=>{
    Object.defineProperty(visualViewport,"height",{value:280,configurable:true});
    Object.defineProperty(visualViewport,"offsetTop",{value:40,configurable:true});
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await el(".workspace[data-keyboard]").waitFor();
  assert.ok(await el(".finder").evaluate(e=>{
    const rect=e.getBoundingClientRect();
    return rect.top>=40 && rect.bottom<=320;
  }));
  await p.evaluate(()=>{
    delete visualViewport.height;
    delete visualViewport.offsetTop;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await el(".workspace[data-keyboard]").waitFor({state:"detached"});
  const pick=el(".find-result").nth(14).locator("button").first();
  await pick.waitFor();
  await pick.evaluate(b=>b.scrollIntoView({block:"center"}));
  const y=await el(".find-list").evaluate(e=>e.scrollTop);
  assert.ok(y>0);
  await pick.tap();
  await el('.is-target[data-index="38"] article:focus').waitFor();
  await tap(".is-target .actions-trigger");
  await back(".action-sheet",chat);
  await p.goBack();
  await el(".finder[open]").waitFor();
  assert.equal(await el(".find-query input").inputValue(),"line");
  assert.match(await el(".find-chips").innerText(),/മായ/);
  assert.equal(await pick.getAttribute("aria-current"),"true");
  assert.ok(Math.abs(await el(".find-list").evaluate(e=>e.scrollTop)-y)<3);
  await back(".finder",chat);
  await tap(".mobile-parent");
  await folder();
  await p.goBack();
  await showHome();
  console.log("Back loop, malformed export, date range, sender shortcut and page 2 search return passed");

  await tap('.file-row [title="Telegram"]');
  await button("Create new").tap();
  await button("New folder").tap();
  await el("[name=name]").fill("Archive 🌻");
  await tap("dialog .primary");
  await el('.crumbs [title="Archive 🌻"]').waitFor();
  const group=p.url();
  for(const [start,count] of [[1,1000],[1001,4000]]) {
    const list=Array.from({length:count},(_,i)=>({
      id:start+i,name:"Test Group "+(start+i),type:"personal_chat",
      messages:[{id:1,type:"message",from:"Alex",date:"2025-06-01T12:00:00",text:"Test caption",
        ...(i===0?{photo:"photos/absent.jpg"}:{})}],
    }));
    await button("Import here").tap();
    const begin=Date.now();
    await el(".file-picker input").setInputFiles({name:"result.json",mimeType:"application/json",
      buffer:Buffer.from(JSON.stringify({chats:{list}}))});
    await button("Select all").tap();
    await button("Preview").tap();
    await tap(".batch-review summary");
    assert.equal(await el(".batch-review li").count(),25);
    assert.match(await el(".batch-review li").first().innerText(),/1 message.*missing/s);
    await tap(".import-dialog .primary");
    const notice=el(".import-notice");
    await notice.waitFor({timeout:180000});
    const report=(await notice.innerText()).replaceAll(",","");
    assert.ok(report.includes("Imported "+count+" chats · "+count+" messages · 0 files saved"));
    assert.match(report,/warning/);
    await tap(".import-notice button");
    await settled();
    const total=start+count-1;
    const stats=await p.evaluate(()=>({
      rows:document.querySelectorAll(".file-row").length,tree:document.querySelectorAll(".tree-row").length,
      dialogs:document.querySelectorAll("dialog.action-sheet").length,elements:document.querySelectorAll("*").length,
    }));
    console.log(total,"chats, import and review ms",Date.now()-begin,stats);
    assert.equal(stats.rows,50);
    assert.ok(stats.tree<70 && !stats.dialogs && stats.elements<1800);
    assert.equal(await el(".file-name bdi").nth(1).innerText(),"Test Group 2");
    const page=el("main .library-pages select").first();
    await page.selectOption(String(total/50-1));
    await el('.file-row [title="Test Group '+total+'"]').waitFor();
    await page.selectOption("0");
  }
  await p.reload();
  await folder();
  await tap('.file-row [title="Test Group 1"]');
  await el(".chat-scroll article").first().waitFor();
  await search("Test caption");
  await tap(".find-options button");
  for (const kind of ["text","image"]) {
    await el(".find-filters select").last().selectOption(kind);
    await el(".find-result mark").first().waitFor();
  }
  await tap('.finder [title="Close"]');
  await settled();
  await tap(".mobile-parent");
  await folder();
  await search("test group 5000");
  await tap(".name-results button");
  await el(".chat-scroll article").first().waitFor();
  await p.goBack();
  await el(".finder[open] .name-results [aria-current=true]").waitFor();
  await tap('.finder [title="Close"]');
  await settled();
  await tap(".mobile-parent");
  await folder();
  assert.equal(p.url(),group);
  await tap(".expand");
  await button("Search all archives").tap();
  await el(".find-query input").fill("🌻");
  await tap(".name-results button");
  await el(".find-strip").waitFor();
  assert.equal(p.url(),group);
  assert.deepEqual(errors,[]);
  console.log("5,000-chat offline library, natural sorting, pagination and Unicode name lookup passed");
} finally {
  await browser?.close();
  server.kill();
}
