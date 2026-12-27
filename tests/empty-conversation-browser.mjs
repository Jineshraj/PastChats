import { chromium } from "../.cache/browser-check/node_modules/playwright-core/index.mjs";
import { telegramZip, single } from "./telegram-fixture.mjs";
import { recent, older } from "./messenger-fixture.mjs";
import { instagramZip } from "./instagram-fixture.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const origin=(process.env.TEST_PAGES_ORIGIN || "http://127.0.0.1:3175")+"/app/";
const server=!process.env.TEST_PAGES_ORIGIN && spawn(process.execPath,["scripts/preview.mjs","--staging"],
  {env:{...process.env,PORT:"3175"},windowsHide:true});
const json=(name,o)=>({name,mimeType:"application/json",buffer:Buffer.from(JSON.stringify(o))});
const zip=async f=>({name:f.name,mimeType:"application/zip",buffer:Buffer.from(await f.arrayBuffer())});
let browser;
try {
  if (server) await once(server.stdout,"data");
  browser=await chromium.launch({channel:"chrome"});
  const ctx=await browser.newContext({hasTouch:true});
  const p=await ctx.newPage();
  p.setDefaultTimeout(10000);
  const l=q=>p.locator(q);
  const button=name=>p.getByRole("button",{name,exact:true});
  const create=async(kind,name)=>{
    await button("Create new").click();
    await button("New "+kind).click();
    await l("input[name=name]").fill(name);
    await l("dialog .primary").click();
    await p.getByRole("heading",{name,exact:true}).waitFor();
    return p.url();
  };
  const cases=[
    ["WhatsApp",1280,"tests/fixtures/android.txt"],
    ["Telegram",375,await zip(await telegramZip()),"Notes"],
    ["Messenger",360,[json("message_1.json",recent),json("message_2.json",older)]],
    ["Instagram",320,await zip(await instagramZip()),"Studio"]
  ];
  await p.goto(origin);
  await p.waitForFunction(()=>navigator.serviceWorker?.controller);
  await ctx.setOffline(true);
  for (const [platform,width,file,choice] of cases) {
    await p.setViewportSize({width,height:730});
    await p.goto(origin+"#"+platform.toLowerCase());
    await p.getByRole("heading",{name:platform,exact:true}).waitFor();
    await create("folder","Family");
    const folder=await create("folder","Weekend");
    const name="Reading list 🌿";
    const chat=await create("conversation",name);
    const open=l(".empty-chat").getByRole("button",{name:"Import chat",exact:true});
    await open.waitFor();
    assert.ok(await open.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    if (width<768) await open.tap(); else await open.click();
    const path=l(".import-body").getByText(platform+" / Family / Weekend / "+name,{exact:true});
    await path.waitFor();
    const input=l(".file-picker input");
    const submit=l(".import-dialog .primary");
    if (platform==="WhatsApp") {
      await input.setInputFiles(json("result.json",single));
      await l(".import-dialog [role=alert]").filter({hasText:/WhatsApp/}).waitFor();
      assert.equal(await submit.isEnabled(),false);
      await button("Cancel").click();
      await open.click();
    }
    await input.setInputFiles(file);
    if (choice) {
      const radio=l(".pick-list input[type=radio]");
      await radio.first().waitFor();
      assert.equal(await button("Select all").count(),0);
      await radio.nth(1).check();
      await l(".pick-list label").filter({hasText:choice}).locator("input").check();
      assert.equal(await l(".pick-list input:checked").count(),1);
      await submit.click();
    }
    await l(".import-results").waitFor();
    await path.waitFor();
    assert.equal(await p.getByLabel(/Destination folder|Conversation name/).count(),0);
    await submit.click();
    const message=l(".chat-scroll article").first();
    await message.waitFor();
    assert.equal(p.url(),chat);
    await p.reload();
    await message.waitFor();
    await p.goto(folder);
    const row=l(".file-row button[title='"+name+"']");
    await row.waitFor();
    assert.equal(await l(".file-row").count(),1);
    await row.click();
    await message.waitFor();
    assert.equal(p.url(),chat);
    console.log(platform,width,"offline import retained original ID, name and nested folder after reload");
  }
} finally {
  await browser?.close();
  if (server) server.kill();
}
