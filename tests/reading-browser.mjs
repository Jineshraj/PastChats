// Synthetic local tests for reading, disclosure and Web Share error handling.
import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const origin="http://127.0.0.1:3150";
const server=spawn(process.execPath,["scripts/preview.mjs","--staging"],{
  env:{...process.env,PORT:"3150"},windowsHide:true,stdio:["ignore","pipe","inherit"]
});
let browser,page;
const issues=[];
const el=s=>page.locator(s);
const button=name=>page.getByRole("button",{name,exact:true});
const title=name=>el('[title="'+name+'"]').first().click();
const shot=async name=>{
  if (process.env.SNAPSHOTS) await page.screenshot({path:".cache/readiness/"+name+".png"});
};
async function pick(file) {
  await el(".rail-actions button").click();
  await el(".import-dialog input[type=file]").setInputFiles(file);
  await el(".import-results").waitFor();
}
async function save() {
  await el(".import-dialog .primary").click();
  await el(".import-dialog").waitFor({state:"detached"});
  await el(".message-row article").first().waitFor();
}
async function current(){
  return page.evaluate(()=>{
    const top=document.querySelector(".chat-scroll").getBoundingClientRect().top;
    const row=Array.from(document.querySelectorAll(".message-row")).find(e=>e.getBoundingClientRect().bottom>top);
    return row?Number(row.dataset.index):-1;
  });
}
const stable=async()=>{
  await el(".message-row article").first().waitFor();
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll(".message-row")).some(e=>!e.querySelector("article")));
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,400)));
  return current();
};
async function near(expected){
  const actual=await stable();
  assert.ok(Math.abs(expected-actual)<=1,"expected "+expected+" got "+actual);
}
try {
  await once(server.stdout,"data");
  browser=await chromium.launch({channel:"chrome",headless:true});
  const context=await browser.newContext({hasTouch:true,viewport:{width:1152,height:760}});
  page=await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror",e=>issues.push(e.message));
  context.on("request",r=>{
    if(!r.url().startsWith(origin+"/")&&!/^(blob:|data:)/.test(r.url()))issues.push("Unexpected request");
  });
  await page.goto(origin+"/app/");
  await el(".file-row").first().waitFor();
  await page.waitForFunction(()=>navigator.serviceWorker.controller);
  console.log("Native share API",await page.evaluate(()=>typeof navigator.share));
  assert.equal(await el(".file-row .soon").count(),0);
  await shot("library");
  await pick("tests/fixtures/ambiguous.txt");
  assert.ok(await el(".date-options select").isVisible());
  assert.ok(await el(".import-dialog .primary").isDisabled());
  await el(".date-options select").selectOption("DMY");
  await el(".import-dialog .primary:enabled").waitFor();
  await el(".import-results > details:not(.date-options) summary").first().click();
  await el(".samples").waitFor();
  await button("Cancel").click();
  const lines=Array.from({length:3400},(_,i)=>"23/09/2025, 14:20 - Alex: Reading "+i+" 🌻 "+("മലയാളം ".repeat(i%11))).join("\n");
  await pick({name:"Notebook.txt",mimeType:"text/plain",buffer:Buffer.from(lines)});
  assert.equal(await el(".samples").isVisible(),false);
  await shot("import");
  await save();
  const notebook=page.url();
  await el(".chat-scroll").evaluate(e=>e.scrollTop=112345);
  const position=await stable();
  assert.ok(position>900);
  console.log("Saved position",position);
  await title("Focus mode");
  assert.ok(!await el(".rail").isVisible());
  await near(position);
  await title("Increase text size");
  await near(position);
  await shot("focus");
  await page.keyboard.press("Escape");
  await near(position);
  await title("Last message");
  await el('[data-index="3399"] article').waitFor();
  const last=await stable();
  assert.ok(last>3370);
  await el(".chat-scroll").evaluate(e=>e.scrollTop=82345);
  const middle=await stable();
  await pick("tests/fixtures/android.txt");
  await save();
  await page.goto(notebook);
  await near(middle);
  await context.setOffline(true);
  await page.reload();
  await near(middle);
  assert.equal(await el(".message-text").first().evaluate(e=>getComputedStyle(e).fontSize),"16px");
  await title("First message");
  await el('[data-index="0"] article').waitFor();
  await page.setViewportSize({width:320,height:640});
  await stable();
  await shot("mobile-reader");
  await el('[data-index="0"] [title="Message actions"]').tap();
  await shot("mobile-actions");
  await button("Share text").tap();
  const preview=await el(".share-dialog textarea").inputValue();
  assert.match(preview,/Reading 0/);
  await page.evaluate(()=>{
    Object.defineProperty(navigator,"canShare",{value:()=>true,configurable:true});
    Object.defineProperty(navigator,"share",{value:async payload=>{
      window.payload=payload;
      window.activation=navigator.userActivation.isActive;
      throw new DOMException("cancel","AbortError");
    },configurable:true});
    Object.defineProperty(navigator,"clipboard",{value:{writeText:async()=>{window.copied=true;}},configurable:true});
  });
  await el(".share-dialog .primary").tap();
  await page.getByText("Cancelled",{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>[window.payload,window.activation,!!window.copied]),[{text:preview},true,false]);
  await page.evaluate(()=>{
    Object.defineProperty(navigator,"share",{value:async()=>{throw new DOMException("blocked","NotAllowedError");}});
    navigator.clipboard.writeText=async()=>{throw new DOMException("blocked","NotAllowedError");};
  });
  await el(".share-dialog .primary").tap();
  await button("Select all").waitFor();
  await page.waitForFunction(()=>document.querySelector(".share-dialog textarea").selectionEnd>0);
  await shot("mobile-fallback");
  for(const selector of [".chat-scroll",".chat-tools",".share-dialog","header",".viewer-nav nav"]) {
    assert.ok(await el(selector).first().evaluate(e=>e.scrollWidth<=e.clientWidth+1),selector+" overflow");
  }
  await el('.share-dialog [title="Close"]').click();
  await el('[data-index="0"] [title="Message actions"]').tap();
  await button("Copy text").tap();
  await button("Select all").waitFor();
  assert.equal(await el(".share-dialog textarea").inputValue(),preview);
  assert.deepEqual(issues,[]);
  console.log("Reading positions, resizing, offline refresh, mobile menu and manual fallback passed");
} catch(error) {
  console.log(issues);
  if (page) await page.screenshot({path:".cache/readiness/reading-failed.png"});
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
