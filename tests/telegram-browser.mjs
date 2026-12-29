import assert from "node:assert/strict";
import { single,telegramZip } from "./telegram-fixture.mjs";

// Runs in the same isolated profile as the WhatsApp readiness checks.
export async function checkTelegram(page,click,audit) {
  const primary=".import-dialog button.primary";
  const shot=async name=>{
    if (process.argv.includes("--screenshots")) await page.screenshot({path:".cache/readiness/telegram-"+name+".png"});
  };
  async function choose(file) {
    await click(".rail-actions button");
    await page.waitForSelector(".file-picker input");
    await page.$eval(".file-picker input",(input,name,bytes)=>{
      const data=new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)],name));
      input.files=data.files;
      input.dispatchEvent(new Event("change",{bubbles:true}));
    },file.name,[...new Uint8Array(await file.arrayBuffer())]);
  }
  const json=new File([JSON.stringify(single)],"result.json");
  const many=Array.from({length:55},(_,i)=>({name:"Sample "+i,messages:[single.messages[0]]}));
  await choose(new File([JSON.stringify({chats:{list:many}})],"result.json"));
  await page.waitForSelector(".chat-picker input[type=search]");
  assert.equal((await page.$$(".pick-list label")).length,50);
  await page.type(".chat-picker input[type=search]","Sample 54");
  await page.waitForFunction(()=>document.querySelectorAll(".pick-list label").length===1);
  await click(".pick-list input");
  await click(primary);
  await page.waitForSelector(".import-results");
  assert.equal(await page.$eval(".import-body input[required]",e=>e.value),"Sample 54");
  await click('.import-dialog [title="Close"]');
  await page.waitForSelector(".import-dialog",{hidden:true});
  await choose(json);
  await page.waitForSelector(".import-results");
  assert.equal(await page.$eval(".import-dialog select",e=>e.value),"telegram");
  assert.match(await page.$eval(".attachment-notice summary",e=>e.innerText),/4 attachments missing/);
  assert.equal(await page.$(".date-options"),null);
  await click(primary);
  await page.waitForSelector(".message-text .bold");
  assert.equal(await page.$eval(".message-text .bold",e=>e.textContent),"മലയാളം");
  assert.match(await page.$eval("blockquote",e=>e.textContent),/Reply to Alex/);
  assert.match(await page.$eval(".system",e=>e.innerText),/invite members/);
  assert.equal(await page.$(".message-text img"),null);

  await choose(await telegramZip());
  await page.waitForSelector(".pick-list");
  assert.equal(await page.$eval(primary,e=>e.disabled),true);
  assert.equal(await page.$eval(".pick-list label:nth-child(3) input",e=>e.disabled),true);
  await page.setViewport({width:320,height:700});
  await click(".pick-list label:nth-child(1) input");
  await click(".pick-list label:nth-child(4) input");
  await shot("pick");
  if (audit) await audit("Telegram selection");
  assert.ok(await page.$eval(".import-body",e=>e.scrollWidth<=e.clientWidth+1));
  await click(primary);
  await page.waitForSelector(".import-results");
  assert.match(await page.$eval(primary,e=>e.innerText),/Import 2 chats/);
  assert.match(await page.$eval(".stats",e=>e.innerText),/8/);
  await shot("preview");
  if (audit) await audit("Telegram preview");
  await click(".import-body .change-selection");
  await page.waitForSelector(".pick-list");
  assert.equal((await page.$$(".pick-list input:checked")).length,2);
  await click(primary);
  await page.waitForSelector(".import-results");
  await click(primary);
  await page.waitForSelector('.file-row [title="Old group"]');
  assert.equal(await page.$('.file-row [title="Skip me"]'),null);
  assert.equal((await page.$$('.file-row [title="Notes 🌻"]')).length,2);
  await page.evaluate(()=>document.querySelectorAll('.file-row [title="Notes 🌻"]')[0].click());
  await page.waitForSelector(".chat-scroll article");
  // The library may sort the two identically named conversations either way.
  if (!await page.$(".image-open")) {
    await click(".mobile-parent");
    await page.waitForSelector('.file-row [title="Old group"]');
    await page.evaluate(()=>document.querySelectorAll('.file-row [title="Notes 🌻"]')[1].click());
  }
  await page.waitForFunction(()=>document.querySelector(".image-open img")?.naturalWidth>0);
  await shot("chat");
  await click(".viewer-nav nav button:nth-child(2)");
  await page.waitForSelector(".gallery-grid img");
  await click(".viewer-nav nav button:nth-child(5)");
  await page.waitForSelector(".link-row");
  assert.match(await page.$eval(".gallery-grid",e=>e.innerText),/example.invalid\/page/);
  await click(".viewer-nav nav button:nth-child(1)");
  await click('header [title="Search messages"]');
  await page.waitForSelector(".find-query input");
  await page.type(".find-query input","മലയാളം");
  await click(".find-result button");
  await click('.is-target [title="Message actions"]');
  await click('.action-sheet[open] .sheet-items button:nth-child(3)');
  await page.waitForSelector('.is-target [title="Remove bookmark"]');
  await click('[title="Close results"]');
  await page.setViewport({width:1280,height:780});
  console.log("Telegram single JSON, multi-chat ZIP selection, reply, media, links, search and bookmark passed");
}
