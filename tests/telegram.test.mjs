import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { single, multi, telegramZip, png } from "./telegram-fixture.mjs";
import { openTelegram } from "../src/core/parsers/telegram.ts";
import { inspectZip } from "../src/core/zip.ts";
import { checkRow } from "../src/core/backup.ts";
import { report } from "../src/core/archive.ts";
import { emptyFilters,searchIndex } from "../src/core/search.ts";
import { db, loadMessages, saveCollection, searchPage, originalFile, setBookmark, applyAction } from "../src/db/library.ts";
import { exportBackup } from "../src/db/backup.ts";
import { verifyBackup } from "../src/db/restore.ts";

const signal=new AbortController().signal;
const noop=()=>{};
const json=data=>new File([JSON.stringify(data)],"result.json");
const standalone=data=>openTelegram(json(data),signal);
const counts=()=>Promise.all(db.tables.map(table=>table.count()));
async function open(file,stop=signal) {
  const zip=await inspectZip(file,stop);
  try {return {...await openTelegram(file,stop,zip),close:zip.close};}
  catch(e) {await zip.close();throw e;}
}

test("single export normalizes Telegram entities, wall clock, replies, service events and missing media",async()=>{
  const source=await standalone(single);
  const [chat]=source.prepare([0],noop);
  const {preview,messages}=chat;
  assert.deepEqual(preview.participants,["Alex","മീര","Kim"]);
  assert.equal(messages[0].text,"Hello മലയാളം 🌻 guide");
  assert.equal(messages[0].telegram.spans[0].style,"bold");
  assert.equal(messages[0].timestamp,Date.UTC(2025,3,5,9,2,3));
  assert.equal(messages[0].originalTimestamp,single.messages[0].date);
  assert.match(messages[1].telegram.quote,/Alex · Hello/);
  assert.equal(messages[2].startsDay,true);
  assert.equal(messages[2].type,"system");
  assert.match(messages[2].text,/Alex · invite members · Kim/);
  assert.equal(messages[3].timestamp,1743948000000);
  assert.equal(messages[4].text,"Line one\nLine two");
  assert.equal(messages[4].telegram.spans[0].style,"italic");
  assert.equal(messages[5].type,"unknown");
  assert.equal(messages[5].telegram.replyTo,999);
  assert.equal(preview.unknown,1);
  assert.equal(report(chat.inventory).counts.missing,4);
  assert.equal(report(chat.inventory).groups.Links,2);
  messages.forEach((row,i)=>checkRow(row,i));
  assert.throws(()=>checkRow({...messages[0],telegram:{spans:[{style:"bold",start:0,end:5000}]}},0),/verification failed/);
});

test("only selected chat files, exact paths, galleries, search, bookmarks and portable restore",async()=>{
  const file=await telegramZip();
  const source=await open(file);
  try {
    assert.deepEqual(source.catalog.map(c=>c.count),[7,1,0,1]);
    for (const bad of [[],[2],[0,0],[-1],[1.5],[4]]) assert.throws(()=>source.prepare(bad,noop));
    const chats=source.prepare([0,3],noop);
    assert.doesNotMatch(JSON.stringify(chats),/PRIVATE/);
    const folder=await applyAction({type:"create",kind:"folder",parentId:"telegram",name:"Testing"});
    const ids=await saveCollection("telegram",chats,"",folder.id,file,signal,noop);
    assert.equal(ids.length,2);
    assert.equal(await db.files.count(),4);
    const chat=await db.conversations.get(ids[0]);
    assert.equal(chat.platform,"telegram");
    assert.equal(chat.imports[0].transcript,"Export/result.json");
    assert.deepEqual(chat.summary.report.groups,{Media:2,Audio:1,Documents:1,Links:2});
    const rows=await loadMessages(ids[0],0,7);
    const image=rows[1].attachments[0];
    assert.deepEqual(Buffer.from(await (await originalFile(ids[0],image.index)).arrayBuffer()),png);
    for(const t of db.tables) assert.doesNotMatch(JSON.stringify(await t.toArray()),/PRIVATE|Skip me|unrelated account/);
    const page=await searchPage(ids[0],0,7);
    assert.deepEqual(searchIndex(page,{...emptyFilters,query:"മലയാളം",kind:"link"}),[0]);
    await setBookmark(ids[0],1,true);
    const verified=await verifyBackup(await exportBackup(folder.id,signal,noop),signal,noop);
    assert.equal(verified.summary.chats,2);
    assert.equal(verified.summary.files,4);
    await verified.restore({});
    const copy=(await db.conversations.toArray()).find(c=>!ids.includes(c.id)&&c.summary.count===7);
    assert.ok(await db.bookmarks.get([copy.id,1]));
    assert.equal(copy.platform,"telegram");
    assert.deepEqual((await loadMessages(copy.id,0,7))[1].telegram,rows[1].telegram);
    assert.deepEqual(Buffer.from(await (await originalFile(copy.id,image.index)).arrayBuffer()),png);
  } finally { await source.close(); }
});

test("a later quota error or cancellation rolls back every selected chat and binary",async()=>{
  const file=await telegramZip(), source=await open(file);
  const before=await counts();
  try {
    const prepare=()=>source.prepare([0,3],noop);
    await assert.rejects(saveCollection("telegram",prepare(),"","whatsapp",file,signal,noop),/Destination/);
    const chats=prepare();
    chats[1].read=async()=>{throw new DOMException("Quota exceeded","QuotaExceededError");};
    await assert.rejects(saveCollection("telegram",chats,"","telegram",file,signal,noop),/Quota/);
    assert.deepEqual(await counts(),before);
    const stop=new AbortController();
    await assert.rejects(saveCollection("telegram",prepare(),"","telegram",file,stop.signal,(_,stage)=>{
      if (stage.startsWith("2 of 2")) stop.abort();
    }));
    assert.ok(stop.signal.aborted);
    assert.deepEqual(await counts(),before);
  } finally {await source.close();}
});

test("account-only and malformed inputs, duplicate transcripts, depth and size bounds fail safely",async()=>{
  for(const data of [{contacts:{}},{chats:{list:[null]}},{messages:[]},[]])
    await assert.rejects(standalone(data),/Telegram/);
  await assert.rejects(openTelegram(new Blob(["{broken"]),signal),/UTF-8/);
  await assert.rejects(openTelegram(new Blob([new Uint8Array([255])]),signal),/UTF-8/);
  await assert.rejects(openTelegram({size:32*1024**2+1},signal),/32 MiB/);
  await assert.rejects(openTelegram(new Blob(["[".repeat(65)+"]".repeat(65)]),signal),/complex/);
  await assert.rejects(standalone({name:"Many",messages:Array(250001).fill(null)}),/250,000/);
  await assert.rejects(open(await telegramZip(single,{"nested/result.json":"{}"})),/exactly one/);
  const source=await standalone({name:"Bad dates",messages:[{date:"2025-02-30T12:00:00",text:"bad"}]});
  assert.throws(()=>source.prepare([0],noop),/timestamps/);
});

test("no remote or parent paths, basename fallback, account directories or WhatsApp markers",async()=>{
  const paths=["https://example.invalid/p.png","../profile_pictures/private.png","profile_pictures/private.png","lists/other_data.json","photos/a.png"];
  const source=await open(await telegramZip({name:"Safety",messages:paths.map((photo,i)=>({
    id:i,photo,text:"<attached: unrelated.txt>",date:"2026-01-02T03:04:05"
  }))}));
  try {
    const [chat]=source.prepare([0],noop);
    assert.equal(chat.inventory.fileBytes,0);
    assert.equal(report(chat.inventory).counts.missing,paths.length);
  } finally {await source.close();}
});

test("100,000 Telegram messages retain repeats, sequence and Unicode",async t=>{
  const file=json({name:"Load",messages:Array.from({length:100000},(_,id)=>({
    id,date:"2026-01-02T03:04:05",from:"Alex",text:"മീര 🌻"
  }))});
  const start=performance.now();
  const source=await openTelegram(file,signal);
  const [chat]=source.prepare([0],noop);
  t.diagnostic("100,000 rows in "+Math.round(performance.now()-start)+" ms");
  assert.equal(chat.messages.length,100000);
  assert.equal(chat.messages[99999].sequence,99999);
  assert.equal(chat.messages[99999].text,"മീര 🌻");
});
