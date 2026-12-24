import assert from "node:assert/strict";
import { first, second, part, instagramZip } from "./instagram-fixture.mjs";

export async function checkInstagram(page,click,audit) {
  const capture=async name=>{
    if (process.argv.includes("--screenshots")) await page.screenshot({path:".cache/readiness/instagram-"+name+".png"});
  };
  const pick=async files=>{
    await click(".expand");
    await click(".rail-actions button");
    await page.waitForSelector(".file-picker input");
    const input=await Promise.all(files.map(async f=>({name:f.name,data:Array.from(new Uint8Array(await f.arrayBuffer()))})));
    await page.$eval(".file-picker input",(el,items)=>{
      const transfer=new DataTransfer();
      for(const f of items) transfer.items.add(new File([new Uint8Array(f.data)],f.name));
      el.files=transfer.files;
      el.dispatchEvent(new Event("change",{bubbles:true}));
    },input);
  };
  const close=async()=>{
    await click('.import-dialog [title="Close"]');
    await page.waitForSelector(".import-dialog",{hidden:true});
  };
  const confirm=".import-dialog .primary";
  await page.setViewport({width:320,height:710});
  await pick([part(second),part(second,2)]);
  await page.waitForFunction(()=>document.querySelector(".import-body")?.innerText.includes("Which app"));
  await capture("choice");
  await page.$$eval(".import-body button",buttons=>buttons.find(b=>b.innerText==="Instagram").click());
  await page.waitForSelector(".import-results");
  assert.match(await page.$eval(".stats",e=>e.innerText),/4/);
  assert.equal(await page.$eval(".import-dialog select",e=>e.value),"instagram");
  await close();
  await pick([part(first)]);
  await page.waitForSelector(".import-results");
  assert.equal(await page.$eval(".import-dialog select",e=>e.value),"instagram");
  await close();
  await pick([await instagramZip()]);
  await page.waitForSelector(".pick-list");
  assert.match(await page.$eval(".chat-picker legend",e=>e.textContent),/Instagram/);
  await click(".pick-list input");
  if (audit) await audit("Instagram selection");
  await click(confirm);
  await page.waitForSelector(".import-results");
  assert.equal(await page.$eval(".import-dialog select",e=>e.value),"instagram");
  assert.ok(await page.$eval(".import-body",e=>e.scrollWidth<=e.clientWidth+1));
  await capture("preview");
  if (audit) await audit("Instagram preview");
  await click(confirm);
  await page.waitForSelector(".reactions");
  await page.waitForFunction(()=>document.querySelector(".image-open img")?.naturalWidth>0);
  await page.waitForFunction(()=>document.querySelectorAll(".chat-scroll article").length===5);
  const expected=[...second.messages,...first.messages].map(m=>m.timestamp_ms).sort((a,b)=>a-b);
  assert.ok(await page.evaluate(times=>{
    const format=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
    const days=new Set(times.map(ms=>new Date(ms).toDateString()));
    return document.querySelectorAll(".chat-scroll .day-label").length===days.size &&
      times.every((ms,i)=>document.querySelectorAll(".chat-scroll time")[i].textContent===format.format(ms));
  },expected));
  assert.ok(!await page.$('.rail [title="Another"]'));
  await capture("viewer");
  if(audit) await audit("Instagram viewer");
  await click(".viewer-nav nav button:nth-child(2)");
  await page.waitForSelector(".gallery-grid img");
  await click(".viewer-nav nav button:nth-child(5)");
  await page.waitForSelector(".link-row");
  await click(".viewer-nav nav button:nth-child(1)");
  await click('[title="Jump to date"]');
  await page.waitForSelector(".jump-dialog input");
  const index=await page.$eval(".jump-dialog input",(input,times)=>{
    const last=new Date(times.at(-1));
    const matches=times.findIndex(ms=>new Date(ms).toDateString()===last.toDateString());
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,input.max);
    input.dispatchEvent(new Event("input",{bubbles:true}));
    return matches;
  },expected);
  if (process.argv[2]==="chrome") assert.equal(index,2);
  await click(".jump-dialog .primary");
  await page.waitForSelector('.is-target[data-index="'+index+'"]');
  await click('[title="Close results"]');
  await click('header [title="Search messages"]');
  await page.waitForSelector(".find-query input");
  await page.type(".find-query input","മലയാളം");
  await click(".find-result button");
  await click('.is-target [title="Message actions"]');
  await click('.action-sheet[open] .sheet-items button:nth-child(3)');
  await page.waitForSelector('.is-target [title="Remove bookmark"]');
  await click('[title="Close results"]');
  console.log("Instagram app choice, multipart JSON, ZIP selection, local time, galleries, Unicode search and bookmark passed");
}
