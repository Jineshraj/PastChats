import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { older,recent,file,messengerZip,oldText,thread,base } from "./messenger-fixture.mjs";
import { png } from "./telegram-fixture.mjs";
import { openMeta,repairLegacy,isMeta } from "../src/core/parsers/meta.ts";
import { inspectZip } from "../src/core/zip.ts";
import { checkRow } from "../src/core/backup.ts";
import { report } from "../src/core/archive.ts";
import { emptyFilters,searchIndex } from "../src/core/search.ts";
import { db,loadMessages,saveCollection,searchPage,originalFile,setBookmark } from "../src/db/library.ts";
import { exportBackup } from "../src/db/backup.ts";
import { verifyBackup } from "../src/db/restore.ts";

const openMessenger=(files,signal,zip)=>openMeta(files,signal,"messenger",zip);
const signal=new AbortController().signal;
const noop=()=>{};
const counts=()=>Promise.all(db.tables.map(t=>t.count()));
const read=async files=>(await openMessenger(files,signal)).prepare([0],noop)[0];
test("Messenger byte escapes repair mixed Unicode while keeping the original option",async()=>{
  for(const value of ["മലയാളം","🎉👨‍👩‍👧‍👦","François","العربية","🌻 中文"]) {
    assert.equal(repairLegacy(oldText(value)+" 東京"),value+" 東京");
    assert.equal(repairLegacy(value),value);
  }
  for(const value of ["Ångström","São Paulo","ÿ","\u00c3","\u00ed\u00a0\u0080"]) assert.equal(repairLegacy(value),value);
  const source=await openMessenger([file(older,2)],signal);
  assert.equal(source.prepare([0],noop,false)[0].messages[0].text,older.messages[2].content);
  assert.equal(source.prepare([0],noop)[0].messages[0].text,"മലയാളം 🎉 café 東京");
  assert.equal(isMeta({name:"Telegram",messages:[{date:"",text:"a"}]}),false);
  assert.ok(isMeta(older));
});
test("loose parts combine numerically, retain ties and repeats, reactions, roster and gaps",async()=>{
  const chat=await read([file(recent),file(older,2)]);
  assert.equal(chat.name,"Café 🌻");
  assert.deepEqual(chat.preview.participants,["മീര","Alex","Silent"]);
  assert.equal(chat.preview.system,1);
  assert.equal(chat.preview.count,8);
  assert.match(chat.messages.at(-1).text,/Removed · Robin/);
  assert.deepEqual(chat.messages.slice(1,3).map(row=>row.text),["repeat","repeat"]);
  assert.equal(chat.messages[0].timestamp,1714950000000);
  assert.deepEqual(chat.messages[3].reactions,[{actor:"Zoë",reaction:"❤️"}]);
  assert.equal(report(chat.inventory).counts.missing,4);
  assert.deepEqual((await read([file(older,2),file(recent)])).messages,chat.messages);
  assert.match((await read([file(older,10),file(recent)])).preview.warnings.join(" "),/Missing numbered parts · 8/);
  const row=chat.messages[3];
  assert.throws(()=>checkRow({...row,reactions:[{actor:{},reaction:"!"}]},3),/verification/);
});
test("ZIP selection stores only referenced thread files and preserves Messenger on backup restore",async()=>{
  const f=await messengerZip(), zip=await inspectZip(f,signal);
  try {
    const source=await openMessenger([f],signal,zip);
    assert.deepEqual(source.catalog.map(c=>c.count),[8,1,1]);
    const selected=source.prepare([0,1],noop);
    const ids=await saveCollection("messenger",selected,"","messenger",f,signal,noop);
    assert.equal(ids.length,2);
    assert.equal(await db.files.count(),4);
    for(const table of db.tables) assert.doesNotMatch(JSON.stringify(await table.toArray()),/PRIVATE|Skip me/);
    const chat=await db.conversations.get(ids[0]);
    assert.equal(chat.platform,"messenger");
    assert.deepEqual(chat.summary.report.groups,{Media:2,Audio:1,Links:1,Documents:1});
    assert.equal(chat.summary.report.counts.missing,0);
    assert.deepEqual(searchIndex(await searchPage(ids[0],0,8),{...emptyFilters,query:"മലയാളം",sender:"മീര"}),[0,3]);
    await setBookmark(ids[0],3,true);
    const backup=await exportBackup("messenger",signal,noop);
    const ready=await verifyBackup(backup,signal,noop);
    assert.equal(ready.summary.files,4);
    await ready.restore({});
    const copy=(await db.conversations.toArray()).find(c=>!ids.includes(c.id)&&c.summary.count===8);
    assert.ok(copy.summary.participants.includes("Silent"));
    assert.ok(await db.bookmarks.get([copy.id,3]));
    const [row]=await loadMessages(copy.id,3,4);
    assert.deepEqual(row.reactions,[{actor:"Zoë",reaction:"❤️"}]);
    assert.deepEqual(Buffer.from(await (await originalFile(copy.id,row.attachments[0].index)).arrayBuffer()),png);
  } finally { await zip.close(); }
});
test("Messenger media cannot cross into another chat, account data, unsafe paths or external URLs",async()=>{
  const photos=["https://example.invalid/other.png","../photos/pic.png",base+"inbox/private_11/photos/pic.png",
    "personal_information/profile.json","photos/unknown.png"];
  const f=await messengerZip({[base+thread+"/message_1.json"]:JSON.stringify({...recent,messages:[
    {sender_name:"Alex",timestamp_ms:1714950000000,photos:photos.map(uri=>({uri}))}
  ]})});
  const zip=await inspectZip(f,signal);
  try {
    const [chat]=(await openMessenger([f],signal,zip)).prepare([0],noop);
    assert.equal(chat.inventory.fileBytes,0);
    assert.equal(report(chat.inventory).counts.missing,5);
  } finally {await zip.close();}
});
test("Messenger rejects duplicate, conflicting, malformed and oversized parts without writes",async()=>{
  const before=await counts();
  await assert.rejects(read([file(recent),file(older)]),/Duplicate/);
  await assert.rejects(read([file(recent),file({...older,thread_path:"other"},2)]),/different conversations/);
  await assert.rejects(read([file({personal_information:{}})]),/unsupported/);
  await assert.rejects(read([file({participants:[],messages:[{timestamp:123}]})]),/timestamp_ms/);
  await assert.rejects(read([new File([new Uint8Array([255])],"message_1.json")]),/UTF-8/);
  await assert.rejects(read([{name:"message_1.json",size:20*1024**2},{name:"message_2.json",size:13*1024**2}]),/32 MiB/);
  const f=await messengerZip(),zip=await inspectZip(f,signal);
  try {
    const source=await openMessenger([f],signal,zip);
    const chats=source.prepare([1,0],noop);
    chats[1].read=async()=>{ throw new DOMException("Quota","QuotaExceededError"); };
    await assert.rejects(saveCollection("messenger",chats,"","messenger",f,signal,noop),/Quota/);
    assert.deepEqual(await counts(),before);
  } finally {await zip.close();}
});
test("Messenger conversion keeps 100,000 messages",async t=>{
  const f=file({title:"Load",participants:[{name:"Tester"}],messages:Array.from({length:100000},(_,i)=>({
    sender_name:"Tester",timestamp_ms:1714950000000-i,content:"മീര 🌻"
  }))});
  const start=performance.now(),chat=await read([f]);
  t.diagnostic("100,000 messages in "+Math.round(performance.now()-start)+" ms");
  assert.equal(chat.messages.length,100000);
  assert.equal(chat.messages[0].timestamp,1714950000000-99999);
  assert.equal(chat.messages.at(-1).text,"മീര 🌻");
});
