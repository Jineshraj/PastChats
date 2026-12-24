import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { first, second, thread, part, instagramZip } from "./instagram-fixture.mjs";
import { recent } from "./messenger-fixture.mjs";
import { png } from "./telegram-fixture.mjs";
import { metaFormats, openMeta } from "../src/core/parsers/meta.ts";
import { inspectZip } from "../src/core/zip.ts";
import { report } from "../src/core/archive.ts";
import { buildPage, emptyFilters, searchIndex } from "../src/core/search.ts";
import { localDay, midnight } from "../src/core/time.ts";
import { db, loadMessages, saveCollection, searchPage, originalFile, setBookmark } from "../src/db/library.ts";
import { exportBackup } from "../src/db/backup.ts";
import { verifyBackup } from "../src/db/restore.ts";

const signal=new AbortController().signal, noop=()=>{};
test("a three-platform v4 library gains just one Instagram root without a schema change",async()=>{
  await db.open();
  const version=db.verno;
  await db.folders.delete("instagram");
  const before=await db.folders.toArray();
  assert.equal(before.length,3);
  for (let i=0;i<2;i++) {
    db.close();
    await db.open();
    assert.equal(db.verno,version);
    const rows=await db.folders.toArray();
    assert.equal(rows.length,4);
    assert.deepEqual(rows.filter(f=>f.id!=="instagram"),before);
    assert.equal(rows.find(f=>f.id==="instagram").kind,"platform");
  }
});

test("Instagram loose parts preserve ties, reactions, captions, Unicode and missing media",async()=>{
  const source=await openMeta([part(second,2),part(first)],signal);
  assert.equal(source.platform,"instagram");
  const [chat]=source.prepare([0],noop);
  assert.equal(chat.preview.count,5);
  assert.equal(report(chat.inventory).counts.missing,2);
  assert.deepEqual(chat.messages.slice(0,3).map(r=>r.text),["Good night","Good night","മലയാളം 🌻"]);
  assert.equal(chat.messages[2].reactions[0].reaction,"💚");
  assert.equal(chat.messages[4].text,"Studio share\nhttps://example.invalid/reel/42");
  assert.equal((await openMeta([part(recent)],signal)).platform,"messenger");
  assert.equal(await openMeta([part(second)],signal),undefined);
  await assert.rejects(openMeta([part(second),part(first)],signal),/Duplicate/);
  await assert.rejects(openMeta([part(first),part({...second,thread_path:"other"},2)],signal),/different conversations/);
  await assert.rejects(openMeta([{size:34*1024**2}],signal,"instagram"),/32 MiB/);
});

test("Instagram selected ZIP persists only referenced assets and round-trips in a portable backup",async()=>{
  const file=await instagramZip(), zip=await inspectZip(file,signal);
  try {
    assert.deepEqual(metaFormats(zip),["instagram"]);
    const source=await openMeta([file],signal,"instagram",zip);
    assert.deepEqual(source.catalog.map(c=>c.count),[5,1]);
    const chats=source.prepare([0],noop);
    assert.equal(chats[0].preview.participants.includes("Quiet"),true);
    const [id]=await saveCollection("instagram",chats,"Studio","instagram",file,signal,noop);
    const chat=await db.conversations.get(id);
    assert.equal(chat.parentId,"instagram");
    assert.deepEqual(chat.summary.report.groups,{Media:1,Audio:1,Documents:0,Links:1});
    assert.equal(await db.files.count(),2);
    for (const table of db.tables) assert.doesNotMatch(JSON.stringify(await table.toArray()),/PRIVATE|Another/);
    assert.deepEqual(searchIndex(await searchPage(id,0,5),{...emptyFilters,query:"മലയാളം",kind:"image"}),[2]);
    await setBookmark(id,2,true);
    const backup=await exportBackup("instagram",signal,noop);
    const ready=await verifyBackup(backup,signal,noop);
    await ready.restore({});
    const copy=(await db.conversations.toArray()).find(c=>c.id!==id);
    assert.equal(copy.platform,"instagram");
    assert.ok(copy.summary.participants.includes("Quiet"));
    assert.ok(await db.bookmarks.get([copy.id,2]));
    const [row]=await loadMessages(copy.id,2,3);
    assert.equal(row.timestamp,first.messages[2].timestamp_ms);
    assert.equal(row.reactions[0].actor,"Mina");
    assert.deepEqual(Buffer.from(await (await originalFile(copy.id,row.attachments[0].index)).arrayBuffer()),png);
  } finally { await zip.close(); }
});

test("Instagram excludes Facebook threads in mixed ZIPs and rejects remote or cross-thread media",async()=>{
  const file=await instagramZip({["your_facebook_activity/messages/"+thread+"message_1.json"]:JSON.stringify(recent)});
  const zip=await inspectZip(file,signal);
  try {
    assert.deepEqual(metaFormats(zip).sort(),["instagram","messenger"]);
    for (const [platform,count] of [["instagram",2],["messenger",1]]) {
      const source=await openMeta([file],signal,platform,zip);
      assert.equal(source.catalog.length,count);
    }
  } finally {await zip.close();}
  const msg={...first.messages[2],photos:["https://example.invalid/photos/1.png","../photos/1.png","inbox/other/photos/1.png"].map(uri=>({uri}))};
  const source=await openMeta([part({...first,messages:[msg]})],signal,"instagram");
  const [chat]=source.prepare([0],noop);
  assert.equal(report(chat.inventory).counts.missing,3);
  assert.equal(chat.inventory.fileBytes,0);
});

test("Instagram filters use device midnights across DST while UTC and wall-clock searches stay unchanged",async()=>{
  const old=process.env.TZ;
  try {
    process.env.TZ="America/New_York";
    const [chat]=(await openMeta([part(first),part(second,2)],signal)).prepare([0],noop);
    const page=buildPage(chat.messages);
    assert.equal(localDay(chat.messages[0].timestamp),"2024-03-09");
    const filter={...emptyFilters,from:"2024-03-10",to:"2024-03-10"};
    assert.deepEqual(searchIndex(page,filter,undefined,true),[2,3,4]);
    assert.deepEqual(searchIndex(page,filter),[0,1,2,3,4]);
    for (const [day,hours] of [["2024-03-10",23],["2024-11-03",25]])
      assert.equal(midnight(day,true,true)-midnight(day,true),hours*3600000);
    process.env.TZ="Asia/Kolkata";
    assert.deepEqual(searchIndex(page,filter,undefined,true),[0,1,2,3,4]);
  } finally {if (old===undefined) delete process.env.TZ; else process.env.TZ=old;}
});
