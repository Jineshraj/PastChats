import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BlobReader, BlobWriter, ZipReader, ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
import { createHash } from "node:crypto";
import { db, saveImport, setBookmark, applyAction, loadMessages, previewMerge, originalFile, searchPage, gallerySource } from "../src/db/library.ts";
import { exportBackup } from "../src/db/backup.ts";
import { verifyBackup } from "../src/db/restore.ts";
import { openZip } from "../src/core/zip.ts";
import { parseWhatsApp } from "../src/core/parsers/whatsapp.ts";
import { assetFor, matchAssets } from "../src/core/archive.ts";
import { BACKUP_BYTES, BACKUP_MEMBERS, CHUNK, MAX_JSON, sha256 } from "../src/core/backup.ts";
import { portableBudget } from "../src/core/portability.ts";
import { recoverable, overlapMatcher } from "../src/core/merge.ts";

const signal=new AbortController().signal;
const noop=()=>{};
const transcript=lines=>new Blob([lines.map(s=>"31/01/2026, 12:30 PM - Alex: "+s+"\n").join("")]);
async function prepare(blob,zip,target) {
  const parsed=zip?await openZip(blob,"auto",signal,noop):await parseWhatsApp(blob);
  const assets=matchAssets(parsed.messages,parsed.assets ?? [],parsed.transcript);
  const inv={assets,transcript:parsed.transcript,fileBytes:assets.reduce((n,a)=>n+a.size,0),estimated:blob.size};
  const plan=target?await previewMerge(target,parsed.messages,inv,signal,noop,parsed.preview):undefined;
  return {plan,async save(folder="whatsapp",skip=false,recover=false,abort=signal,progress=noop,excludeUnlinked=false) {
    const record={file:zip?"sample.zip":"sample.txt",at:Date.now(),order:"DMY",bytes:blob.size,start:plan?.count ?? 0,
      received:parsed.messages.length,skipped:skip?plan.overlap:0,recovered:0};
    try {
      return await saveImport("Synthetic",folder,parsed.preview,parsed.messages,abort,progress,inv,parsed.read,record,plan,recover,"whatsapp",undefined,excludeUnlinked);
    } finally { await parsed.close?.(); }
  }};
}
const fixture=async name=>new Blob([await readFile("tests/fixtures/"+name+".zip")]);
const folder=async (name,parentId)=>(await applyAction({type:"create",kind:"folder",name,parentId})).id;
const counts=()=>Promise.all(db.tables.map(t=>t.count()));

test("empty exports are blocked before disk writes and older folders remain recoverable",async()=>{
  const handle={createWritable(){assert.fail("Opened a destination for an empty export");}};
  await assert.rejects(exportBackup("root",signal,noop,handle),/No archived messages/);
  const id=await folder("Old structure","whatsapp");
  await assert.rejects(exportBackup(id,signal,noop,handle),/No archived messages/);
  const empty=(await applyAction({type:"create",kind:"conversation",name:"Placeholder",parentId:id})).id;
  await assert.rejects(exportBackup(empty,signal,noop,handle),/No archived messages/);
  async function legacy(folders) {
    const zip=new ZipWriter(new BlobWriter(),{useWebWorkers:false,level:0,zip64:false});
    const manifest=new Blob([JSON.stringify({format:"PastChats",version:1,scope:"root",createdAt:1,folders,chats:[],entries:[]})]);
    await zip.add("manifest.json",new BlobReader(manifest));
    await zip.add("manifest.sha256",new BlobReader(new Blob([await sha256(manifest)])));
    return zip.close();
  }
  await assert.rejects(verifyBackup(await legacy([]),signal,noop),/backup is empty/);
  const ready=await verifyBackup(await legacy([await db.folders.get(id)]),signal,noop);
  assert.equal(ready.summary.messages,0);
  assert.equal(ready.summary.contents[0].restoredName,"Old structure (restored)");
  await ready.restore({});
  assert.ok(await db.folders.filter(f=>f.name==="Old structure (restored)").first());
});

test("single-chat budget covers chunking and more than 10,000 members without relaxing import limits",async()=>{
  const id=await (await prepare(transcript(["capacity"]))).save();
  const chat=await db.conversations.get(id);
  const files=(n,size)=>Array.from({length:n},(_,i)=>assetFor(i+".bin",i,size));
  assert.doesNotThrow(()=>portableBudget(chat,[],files(8,128*1024**2)));
  assert.doesNotThrow(()=>portableBudget(chat,[],files(9999,1)));
  assert.throws(()=>portableBudget(chat,[],files(BACKUP_MEMBERS,1)),/entry limit/);
  assert.throws(()=>portableBudget(chat,[],files(16,128*1024**2)),/2 GiB size limit/);
  const reserve=portableBudget(chat,[],[]);
  assert.throws(()=>reserve([{text:"x".repeat(MAX_JSON)}]),/record page/);
  await assert.rejects(verifyBackup({size:BACKUP_BYTES+1,slice(){throw Error("Unexpected read");}},signal,noop),/2 GiB/);
});

test("a merge over budget rolls back all pending writes and preserves the old chat",async()=>{
  const id=await (await prepare(transcript(["original"]))).save();
  await setBookmark(id,0,true);
  // Stand in for legacy media with metadata only. The budget must not need the binaries.
  await db.assets.bulkAdd(Array.from({length:16},(_,i)=>({
    ...assetFor(i+".bin",i,128*1024**2),conversationId:id,
  })));
  const before=await counts(), original=await db.conversations.get(id);
  const merge=await prepare(await fixture("Android"),true,id);
  await assert.rejects(merge.save(),/portable backup 2 GiB/);
  assert.deepEqual(await counts(),before);
  assert.deepEqual(await db.conversations.get(id),original);
  assert.equal((await loadMessages(id,0,2))[0].text,"original");
  assert.ok(await db.bookmarks.get([id,0]));
  await applyAction({type:"delete",id,count:1});
});

test("capacity checks include the old tail of a partially filled page",async()=>{
  const id=await (await prepare(transcript(Array.from({length:511},()=> "before")))).save();
  await (await prepare(transcript(["🌻","after"]),false,id)).save();
  const backup=await exportBackup(id,signal,noop);
  const verified=await verifyBackup(backup,signal,noop);
  assert.equal(verified.summary.messages,513);
});

test("renaming the target invalidates a pending merge without changing its messages",async()=>{
  const id=await (await prepare(transcript(["Saved"]))).save();
  const next=await prepare(transcript(["New"]),false,id);
  await applyAction({type:"rename",id,name:"Renamed during review"});
  await assert.rejects(next.save(),/destination changed/);
  assert.deepEqual((await loadMessages(id,0,2)).map(r=>r.text),["Saved"]);
});

test("conservative alignment preserves multiplicity and requires explicit skipping",async ()=>{
  const first=await prepare(transcript(["A","yes","yes"]));
  const id=await first.save();
  await setBookmark(id,2,true);
  const next=await prepare(transcript(["yes","yes","yes","B"]),false,id);
  assert.equal(next.plan.overlap,2);
  const stale=await prepare(transcript(["yes","C"]),false,id);
  await next.save("whatsapp",true);
  await assert.rejects(stale.save(),/changed/);
  const keep=await prepare(transcript(["B","C"]),false,id);
  assert.equal(keep.plan.overlap,1);
  await keep.save();
  assert.deepEqual((await loadMessages(id,0,8)).map(r=>r.text),["A","yes","yes","yes","B","B","C"]);
  assert.ok(await db.bookmarks.get([id,2]));
  assert.equal((await searchPage(id,0,7)).rows.length,7);
  const saved=await db.conversations.get(id);
  assert.deepEqual(saved.imports.map(r=>r.skipped),[0,2,0]);
  const repeated=await parseWhatsApp(transcript(["yes","yes","no"]));
  const scan=overlapMatcher(repeated.messages);
  assert.equal(scan([repeated.messages[0],repeated.messages[0],repeated.messages[0]]),2);
  assert.equal(scan([{...repeated.messages[2],sender:"Different"}]),0);
});

test("skipping a matching message can exclude its file without losing the old reference",async ()=>{
  const id=await (await prepare(transcript(["photo.jpg (file attached)"]))).save();
  const zip=await prepare(await fixture("Android"),true,id);
  assert.equal(zip.plan.overlap,1);
  assert.equal(zip.plan.recover,1);
  await zip.save("whatsapp",true,false,signal,noop,true);
  const rows=await loadMessages(id,0,3);
  assert.equal(rows.length,2);
  assert.equal(rows[0].attachments[0].state,"missing");
  assert.equal((await db.conversations.get(id)).summary.report.unlinked,0);
  assert.equal(await db.files.where(":id").between([id,0],[id,Infinity]).count(),0);
});

test("recover a missing file from an overlapping ZIP without replacing a message",async ()=>{
  const txt=transcript(["photo.jpg (file attached)"]);
  const id=await (await prepare(txt)).save();
  const before=(await loadMessages(id,0,1))[0];
  assert.equal(before.attachments[0].state,"missing");
  const zip=await prepare(await fixture("Android"),true,id);
  assert.equal(zip.plan.overlap,1);
  assert.equal(zip.plan.recover,1);
  const a=before.attachments[0];
  assert.equal(recoverable([a],[{...a,index:1},{...a,index:2}]).size,0);
  await zip.save("whatsapp",true,true);
  const rows=await loadMessages(id,0,2);
  assert.equal(rows[0].text,before.text);
  assert.equal(rows[0].attachments[0].state,"available");
  assert.equal(rows[0].attachments[0].sourceSequence,0);
  assert.equal(await gallerySource(id,rows[0].attachments[0],signal),0);
  assert.equal((await db.conversations.get(id)).imports[1].recovered,1);
  assert.ok((await originalFile(id,a.index)).size>0);
});

test("scope, restores, original media, nested folders, provenance and bookmarks round trip",async ()=>{
  const parent=await folder("Family","whatsapp");
  const nested=await folder("Trip",parent);
  const id=await (await prepare(await fixture("Family"),true)).save(nested);
  await setBookmark(id,1,true);
  await applyAction({type:"favorite",id});
  await applyAction({type:"create",kind:"conversation",name:"Empty",parentId:parent});
  const individual=await exportBackup(id,signal,noop);
  const justOne=await verifyBackup(individual,signal,noop);
  assert.equal(justOne.summary.chats,1);
  assert.equal(justOne.summary.folders,2);
  assert.equal(justOne.summary.scope,id);
  assert.equal(justOne.summary.contents.find(c=>c.id===id).kind,"conversation");
  assert.equal(justOne.summary.contents.find(c=>c.id===parent).restoredName,"Family (restored)");
  const backup=await exportBackup(parent,signal,noop);
  const verified=await verifyBackup(backup,signal,noop);
  assert.equal(verified.summary.scope,parent);
  assert.equal(verified.summary.files,10);
  assert.equal(verified.summary.chats,2);
  assert.equal(verified.summary.messages,14);
  await verified.restore({});
  const root=await db.folders.filter(f=>f.name==="Family (restored)").first();
  const sub=await db.folders.where("parentId").equals(root.id).first();
  assert.equal(sub.name,"Trip");
  const clone=await db.conversations.where("parentId").equals(sub.id).first();
  assert.notEqual(clone.id,id);
  assert.equal(clone.favorite,true);
  assert.deepEqual(clone.imports,(await db.conversations.get(id)).imports);
  assert.ok(await db.bookmarks.get([clone.id,1]));
  const rows=async id=>(await loadMessages(id,0,14)).map(({conversationId,attachments,...r})=>r);
  assert.deepEqual(await rows(clone.id),await rows(id));
  const restored=await db.assets.where("conversationId").equals(clone.id).toArray();
  for (const asset of restored) {
    if (asset.references) assert.ok(Number.isInteger(asset.sourceSequence));
    assert.equal(await gallerySource(clone.id,asset,signal),asset.sourceSequence);
  }
  for(const file of await db.files.where("conversationId").equals(id).toArray()) {
    assert.equal(await sha256(await originalFile(clone.id,file.index)),createHash("sha256").update(new Uint8Array(await file.blob.arrayBuffer())).digest("hex"));
  }
  const full=await verifyBackup(await exportBackup("root",signal,noop),signal,noop);
  const n=await db.conversations.count();
  assert.equal(full.summary.chats,n);
  await full.restore({});
  assert.equal(await db.conversations.count(),n*2);
});

test("repacked changes with valid ZIP CRC, forged references, unsupported versions and truncation fail verification",async ()=>{
  const id=await (await prepare(transcript(["hello"]))).save();
  const file=await exportBackup(id,signal,noop);
  const before=await counts();
  const reader=new ZipReader(new BlobReader(file),{useWebWorkers:false});
  const data=new Map();
  for (const e of await reader.getEntries()) data.set(e.filename,await e.getData(new BlobWriter(),{useWebWorkers:false}));
  await reader.close();
  assert.equal(await data.get("manifest.sha256").text(),await sha256(data.get("manifest.json")));
  async function repack(map) {
    const z=new ZipWriter(new BlobWriter(),{useWebWorkers:false,level:0});
    for(const [key,value] of map) await z.add(key,new BlobReader(value));
    return z.close();
  }
  const path="0/messages/0";
  const changed=new Map(data);
  changed.set(path,new Blob([(await data.get(path).text()).replace("hello","other")]));
  await assert.rejects(verifyBackup(await repack(changed),signal,noop),/verification/);
  for(const version of [1,99]) {
    const m=JSON.parse(await data.get("manifest.json").text());
    m.version=version;
    const page=JSON.parse(await data.get(path).text());
    page[0].refs=[8000];
    const blob=new Blob([JSON.stringify(page)]);
    changed.set(path,blob);
    Object.assign(m.entries[0],{sha256:await sha256(blob),size:blob.size});
    changed.set("manifest.json",new Blob([JSON.stringify(m)]));
    changed.set("manifest.sha256",new Blob([await sha256(changed.get("manifest.json"))]));
    await assert.rejects(verifyBackup(await repack(changed),signal,noop),version===1?/verification/:/version/);
  }
  await assert.rejects(verifyBackup(file.slice(0,-8),signal,noop));
  assert.deepEqual(await counts(),before);
});

test("estimate, mid-restore quota, cancelled writes and interrupted merges leave no partial records",async ()=>{
  const id=await (await prepare(await fixture("Family"),true)).save();
  const file=await exportBackup(id,signal,noop);
  const ready=await verifyBackup(file,signal,noop);
  const before=await counts();
  await assert.rejects(ready.restore({quota:1,usage:0}),/Insufficient/);
  const add=IDBObjectStore.prototype.add;
  let files=0;
  try {
    IDBObjectStore.prototype.add=function(...args) {
      if (this.name==="files" && ++files===2) throw new DOMException("Full","QuotaExceededError");
      return add.apply(this,args);
    };
    await assert.rejects(ready.restore({}));
    assert.equal(files,2);
  } finally { IDBObjectStore.prototype.add=add; }
  const cancel=new AbortController();
  const retry=await verifyBackup(file,cancel.signal,(percent,stage)=>{if (stage.startsWith("Restoring") && percent>20) cancel.abort();});
  await assert.rejects(retry.restore({}));
  const stop=new AbortController();
  await assert.rejects(exportBackup(id,stop.signal,()=>stop.abort()));
  const merge=await prepare(transcript(["do not commit"]),false,id);
  const abort=new AbortController();
  await assert.rejects(merge.save("whatsapp",false,false,abort.signal,()=>abort.abort()));
  assert.deepEqual(await counts(),before);
});

test("multi-part originals stream to a writable destination and restore byte for byte",async ()=>{
  const bytes=new Uint8Array(CHUNK*2+77);
  bytes[0]=1;
  bytes[CHUNK]=2;
  bytes[CHUNK*2]=3;
  const z=new ZipWriter(new BlobWriter(),{level:0,useWebWorkers:false});
  await z.add("_chat.txt",new BlobReader(transcript(["multi.bin (file attached)"])));
  await z.add("multi.bin",new BlobReader(new Blob([bytes])));
  const id=await (await prepare(await z.close(),true)).save();
  const parts=[];
  let closed=false,aborted=false;
  const handle={createWritable:async()=>({
    write:async part=>{parts.push(new Blob([part]));},
    close:async()=>{closed=true;},
    abort:async()=>{aborted=true;},
  })};
  assert.equal(await exportBackup(id,signal,noop,handle),undefined);
  assert.equal(closed,true);
  assert.equal(aborted,false);
  const backup=new Blob(parts);
  const ready=await verifyBackup(backup,signal,noop);
  assert.equal(ready.summary.bytes,bytes.length);
  const existing=new Set(await db.conversations.toCollection().primaryKeys());
  await ready.restore({});
  const restored=await db.conversations.filter(c=>!existing.has(c.id)).first();
  assert.equal(await sha256(await originalFile(restored.id,0)),createHash("sha256").update(bytes).digest("hex"));
  closed=false;
  const cancel=new AbortController();
  await assert.rejects(exportBackup(id,cancel.signal,(n)=>{if (n>5) cancel.abort();},handle));
  assert.equal(closed,false);
  assert.equal(aborted,true);
});
