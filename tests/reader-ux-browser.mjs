// Offline, synthetic checks on the latest local staging build. See docs/backup.md.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { BlobReader, BlobWriter, ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
import { telegramZip, png } from "./telegram-fixture.mjs";
import { messengerZip } from "./messenger-fixture.mjs";
import { instagramZip } from "./instagram-fixture.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3186"},windowsHide:true});
const zip=async f=>({name:f.name,mimeType:"application/zip",buffer:Buffer.from(await f.arrayBuffer())});
async function whatsappZip() {
  const writer=new ZipWriter(new BlobWriter(),{useWebWorkers:false});
  const messages=Array.from({length:1500},(_,i)=>"Reading "+i);
  messages[0]="Opening message";
  messages[2]="https://example.invalid/site";
  messages[715]="note.txt (file attached)";
  messages[1023]="photo.png (file attached)";
  messages[1050]="photo.png (file attached)";
  messages[1210]="https://example.invalid/site";
  const source=messages.map(m=>"23/09/2025, 14:20 - Alex: "+m).join("\n");
  for(const [name,data] of Object.entries({"_chat.txt":source,"photo.png":png,"note.txt":"Synthetic","unused.png":png})) {
    await writer.add(name,new BlobReader(new Blob([data])));
  }
  return zip(new File([await writer.close()],"Reading.zip"));
}
let browser;
try {
  await once(server.stdout,"data");
  browser=await chromium.launch({channel:"chrome"});
  const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:375,height:667}});
  const p=await context.newPage();
  const errors=[];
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

  const choose=async (file,platform)=>{
    await el(".file-picker input").setInputFiles(file);
    if (platform!=="WhatsApp") {
      await tap(".pick-list input");
      await tap(".import-dialog .primary");
    }
    await el(".import-results").waitFor();
  };
  await p.goto("http://127.0.0.1:3186/app/");
  await el(".file-row").first().waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller);
  await context.setOffline(true);
  const shot=async name=>{
    if (process.env.SNAPSHOTS) await p.screenshot({path:".cache/reader-"+name+".png"});
  };
  const fits=async q=>assert.ok(await el(q).first().evaluate(e=>e.scrollWidth<=e.clientWidth+1),q+" overflows");
  const touchSize=async q=>{
    const rect=await el(q).first().boundingBox();
    assert.ok(rect && rect.width>=44 && rect.height>=44,q+" touch size "+JSON.stringify(rect));
  };
  const tab=name=>el(".viewer-nav nav").getByRole("button",{name,exact:true}).tap();
  for(const [platform,width,file,sender,targets] of [
    ["WhatsApp",320,await whatsappZip(),"Alex",[["Media",1023],["Documents",715],["Links",1210,1]]],
    ["Telegram",375,await zip(await telegramZip()),"Alex",[["Media",1],["Audio",3],["Documents",4],["Links",0]]],
    ["Messenger",360,await zip(await messengerZip()),"Alex",[["Media",6],["Media",3,1],["Audio",4],["Documents",5],["Links",5]]],
    ["Instagram",390,await zip(await instagramZip()),"Noor",[["Media",2],["Audio",3],["Links",4]]]
  ]) {
    await size(width,568);
    await tap('.file-row [title="'+platform+'"]');
    await button("Import here").tap();
    await choose(file,platform);
    if (platform==="WhatsApp") await p.getByLabel("Keep unlinked files").check();
    await tap(".import-dialog .primary");
    await el(".chat-scroll article").first().waitFor();
    const chat=p.url();
    await shot(platform);
    for (const q of [".chat-tools",".viewer-nav nav",".chat-scroll"]) await fits(q);
    for (const q of [".health-button",".focus-toggle",".reading-settings",".chat-status button",".message-actions button",".viewer-nav nav button"]) {
      await touchSize(q);
    }
    await tap(".health-button");
    await touchSize('.health [title="Close"]');
    await tap('.health [title="Close"]');
    await button("Reading settings").tap();
    await visible(".reading-dialog .perspective select");
    await touchSize('.reading-dialog [title="Close"]');
    await touchSize(".reading-dialog .size-controls button");
    assert.match(await el(".reading-dialog").innerText(),/My Perspective/);
    const perspective=p.getByRole("combobox",{name:"My Perspective",exact:true});
    await perspective.selectOption(sender);
    await el("article.mine").first().waitFor();
    await tap('.reading-dialog [title="Increase text size"]');
    await shot("settings-"+platform);
    await back(".reading-dialog[open]",chat);
    await p.reload();
    await el("article.mine").first().waitFor();
    assert.equal(await el(".message-text").first().evaluate(e=>getComputedStyle(e).fontSize),"16px");
    await button("Reading settings").tap();
    assert.equal(await perspective.inputValue(),sender);
    await perspective.selectOption("");
    await el("article.mine").first().waitFor({state:"detached"});
    await tap('.reading-dialog [title="Reset text size"]');
    await tap('.reading-dialog [title="Close"]');
    await tap(".focus-toggle");
    await visible(".size-controls button");
    await fits(".chat-tools");
    await tap(".focus-toggle");
    for(const [group,sequence,n=0] of targets) {
      await tab(group);
      const source=el(".gallery-source button").nth(n);
      await source.waitFor();
      await touchSize(".gallery-source button");
      await fits(".gallery-scroll");
      if(group==="Media"){
        const card=el(".gallery-card").filter({has:el(".gallery-source button")}).first();
        await card.locator(".image-open").tap();
        await touchSize('.media-modal[open] [title="Close viewer"]');
        await tap('.media-modal[open] [title="Close viewer"]');
        if(platform==="WhatsApp"){
          const unlinked=el(".gallery-card").filter({hasText:"Unlinked file"});
          assert.equal(await unlinked.count(),1);
          assert.equal(await unlinked.locator(".gallery-source button").count(),0);
        }
        await shot("gallery-"+platform);
      }
      await source.tap();
      const q='.is-target[data-index="'+sequence+'"] article';
      await el(q).waitFor();
      await p.waitForFunction(selector=>{
        const row=document.querySelector(selector)?.getBoundingClientRect();
        const viewport=document.querySelector(".chat-scroll").getBoundingClientRect();
        return row && row.top<viewport.bottom && row.bottom>viewport.top;
      },q);
      assert.equal(p.url(),chat);
    }
    await size(640,320);
    await shot("wide-"+platform);
    await fits(".chat-tools");
    await fits(".viewer-nav nav");
    await button("Reading settings").tap();
    await fits(".reading-dialog");
    await visible(".perspective select");
    await tap('.reading-dialog [title="Close"]');
    await size(width,568);
    await tap(".mobile-parent");
    await button("Import here").waitFor();
    await tap(".mobile-parent");
    await el('.file-row [title="WhatsApp"]').waitFor();
    console.log(platform,width,"offline settings, touch controls and gallery sources passed",targets);
  }
  await tap("main .compact-action.btn.mt-3");
  await touchSize('.backup-dialog [title="Close"]');
  await tap('.backup-dialog [title="Close"]');
  await size(1280,800);
  await tap('.file-row [title="WhatsApp"]');
  await tap(".file-row button.grow");
  await el(".chat-scroll article").first().waitFor();
  await button("Reading settings").click();
  await fits(".reading-dialog");
  await shot("desktop");
  await p.keyboard.press("Escape");
  await el(".reading-dialog[open]").waitFor({state:"hidden"});
  assert.deepEqual(errors,[]);
  console.log("Backup close, desktop settings, Escape and offline checks passed");
} finally {
  await browser?.close();
  server.kill();
}
