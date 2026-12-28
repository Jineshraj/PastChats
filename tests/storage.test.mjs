import "fake-indexeddb/auto";
import Dexie from "dexie";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { telegramZip,single } from "./telegram-fixture.mjs";
import { BlobReader, BlobWriter, ZipReader } from "@zip.js/zip.js/lib/zip-core.js";

test("built worker rolls back quota failures, persists blobs and publishes the report", {skip:!existsSync("public/app/import-worker.js")}, async () => {
  globalThis.self=globalThis;
  const sent=[];
  globalThis.postMessage = response => sent.push(response);
  runInThisContext(await readFile("public/app/import-worker.js","utf8"));
  const file = new File([await readFile("tests/fixtures/Family.zip")],"Family.zip");
  const request = async data => {await self.onmessage({data});return sent.at(-1);};
  const oversized=await request({type:"read",file:{name:"chat.txt",size:32*1024**2+1},order:"auto"});
  assert.match(oversized.reason,/32 MiB/);
  const unsupported=await request({type:"read",file:new File(["{}"],"result.json"),order:"auto"});
  assert.match(unsupported.reason,/Telegram Desktop/);
  const mixed=await telegramZip(single,{"_chat.txt":"23/04/2025, 10:00 - Alex: WhatsApp message"});
  const readMixed={type:"read",file:mixed,order:"auto"};
  assert.equal((await request(readMixed)).type,"mixed");
  const telegram=await request({...readMixed,format:"telegram"});
  assert.equal(telegram.batch.name,single.name);
  assert.equal(telegram.report.unlinked,0);
  const whatsapp=await request({...readMixed,format:"whatsapp"});
  assert.equal(whatsapp.preview.count,1);
  assert.equal(whatsapp.report.transcript,"Export/_chat.txt");
  assert.equal((await request({type:"read",file,order:"auto"})).type,"preview");
  const save = {type:"save",name:"Synthetic",parentId:"whatsapp",unlinked:"keep"};
  assert.match((await request({...save,unlinked:undefined})).reason,/unlinked files/);
  await request({type:"read",file,order:"auto"});
  const add = IDBObjectStore.prototype.add;
  let writes=0;
  try {
    IDBObjectStore.prototype.add = function(...args) {
      if (this.name === "files" && ++writes===2) throw new DOMException("Quota exhausted","QuotaExceededError");
      return add.apply(this,args);
    };
    assert.equal((await request(save)).type,"failed");
    assert.equal(writes,2);
  } finally { IDBObjectStore.prototype.add=add; }
  const db = new Dexie("PastChatsDB");
  await db.open();
  for (const table of ["conversations","assets","files","messages","searchPages"]) assert.equal(await db.table(table).count(),0);
  await request({type:"read",file,order:"auto"});
  const result = await request(save);
  assert.equal(result.type,"saved",result.reason);
  const chat = await db.table("conversations").get(result.id);
  assert.equal(chat.summary.report.counts.corrupt,1);
  assert.equal(await db.table("files").count(),10);
  assert.equal(await db.table("messages").count(),14);
  assert.equal(await db.table("searchPages").count(),1);
  assert.ok((await db.table("files").get([result.id,0])).blob.size>100);
  const zip = new ZipReader(new BlobReader(file),{useWebWorkers:false});
  const entries = await zip.getEntries();
  for (const asset of await db.table("assets").toArray()) {
    if (asset.state !== "unsupported") continue;
    const original = await entries.find(e=>e.filename===asset.name).getData(new BlobWriter());
    const stored = await db.table("files").get([result.id,asset.index]);
    assert.deepEqual(await stored.blob.arrayBuffer(),await original.arrayBuffer());
  }
  await zip.close();
  const other=new File(["31/01/2026, 12:30 - Other: Different chat"],"other.txt");
  const preview=await request({type:"read",file:other,order:"auto",target:result.id});
  assert.ok(preview.merge.review.reasons.length);
  assert.match((await request(save)).reason,/Review the conversations/);
  assert.equal(await db.table("messages").count(),14);
  await request({type:"read",file,order:"auto"});
  let cancelled = false;
  globalThis.postMessage = event => {
    sent.push(event);
    if (!cancelled && event.stage==="Extracting files" && event.percent>15) {
      cancelled = true;
      void request({type:"cancel"});
    }
  };
  assert.equal((await request(save)).type,"cancelled");
  assert.equal(await db.table("conversations").count(),1);
  assert.equal(await db.table("files").count(),10);
  assert.equal(await db.table("messages").count(),14);
  db.close();
});
