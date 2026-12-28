import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { BlobReader, BlobWriter, ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
import { mergeReview, reviewFiles, unlinkedFiles, spaceWithout } from "../src/core/merge.ts";
import { assetFor, matchAssets, report } from "../src/core/archive.ts";
import { openZip } from "../src/core/zip.ts";
import { db, saveImport, loadMessages, originalFile, previewMerge } from "../src/db/library.ts";
import { exportBackup } from "../src/db/backup.ts";
import { verifyBackup } from "../src/db/restore.ts";

const signal=new AbortController().signal;
const noop=()=>{};
test("message overlap, names and date windows inform review without proving identity",()=>{
  const current={participants:["Ana","മീര"],start:100,end:200};
  const incoming={participants:["ANA","മീര"],start:201,end:300};
  const assess=(changes,overlap=0)=>mergeReview(current,{...incoming,...changes},overlap);
  assert.equal(assess({}).shared,2);
  assert.match(assess({}).reasons.join(" "),/No matching messages/);
  const different=mergeReview(current,{...incoming,participants:[...incoming.participants,"Lee"]},0,"Group","Other.txt");
  assert.equal(different.shared,2);
  assert.equal(different.onlyIncoming,1);
  assert.match(different.reasons.join(" "),/export name differs/);
  assert.match(assess({participants:["Ana"]}).reasons.join(" "),/Only one/);
  assert.match(assess({participants:["Bob"]}).reasons.join(" "),/No participant/);
  assert.match(assess({participants:[]}).reasons.join(" "),/too few/);
  assert.match(assess({start:150}).reasons.join(" "),/appended/);
  assert.deepEqual(assess({participants:["Ana"],start:150},2).reasons,[]);
  assert.ok(assess({participants:["Bob"]},1).reasons.length);
});

test("unlinked review follows overlap, reused files, recovery and storage estimates",()=>{
  const files=["unused","skipped","shared","recover"].map((name,i)=>assetFor(name+".jpg",i,100));
  const rows=[{attachments:files.slice(1)},{attachments:[files[2]]}];
  for (const row of rows) for (const asset of row.attachments) asset.references++;
  const fileInfo=reviewFiles(files,rows,{overlap:1,recoveryIndexes:[3]});
  const list=(skip,recover)=>unlinkedFiles(fileInfo,skip,recover).map(f=>f.name);
  assert.deepEqual(list(false,false),["unused.jpg"]);
  assert.deepEqual(list(true,false),["unused.jpg","skipped.jpg","recover.jpg"]);
  assert.deepEqual(list(true,true),["unused.jpg","skipped.jpg"]);
  assert.equal(spaceWithout(10000,fileInfo),10000-330-3*2048);
});

test("excluding unrelated and ambiguous files avoids extraction and preserves correct indexes through restore",async()=>{
  const writer=new ZipWriter(new BlobWriter(),{useWebWorkers:false});
  const line=s=>"31/01/2026, 09:15 - Ana: "+s;
  const entries=[["_chat.txt",["note.txt (file attached)","photo.jpg (file attached)","https://example.invalid"].map(line).join("\n")],
    ["extra/personal.json","UNLINKED_PRIVATE"],["a/photo.jpg","one"],["note.txt","KEEP_FILE"],["b/photo.jpg","two"]];
  for (const [name,value] of entries) await writer.add(name,new BlobReader(new Blob([value])));
  const z=await openZip(await writer.close(),"auto",signal,noop);
  try {
    const assets=matchAssets(z.messages,z.assets,z.transcript);
    const inventory={assets,transcript:z.transcript,estimated:100000,fileBytes:28};
    assert.equal(report(inventory).unlinked,3);
    const read=[];
    const id=await saveImport("Case","whatsapp",z.preview,z.messages,signal,noop,inventory,
      (a,onBytes)=>{read.push(a.name);return z.read(a,onBytes);},
      {file:"Synthetic.zip",bytes:100,at:Date.now(),order:"DMY",start:0,received:3,skipped:0,recovered:0},
      undefined,false,"whatsapp",undefined,true);
    assert.deepEqual(read,["note.txt"]);
    const plan=await previewMerge(id,[],{...inventory,assets:[]},signal,noop,{participants:["Other"],start:1,end:2});
    assert.match(plan.review.reasons.join(" "),/No participant/);
    const backup=await exportBackup(id,signal,noop);
    assert.doesNotMatch(await backup.text(),/UNLINKED_PRIVATE|personal\.json/);
    const verified=await verifyBackup(backup,signal,noop);
    assert.equal(verified.summary.files,1);
    await verified.restore({});
    const restored=await db.conversations.filter(c=>c.id!==id).first();
    for (const key of [id,restored.id]) {
      const [a,b]=await loadMessages(key,0,3);
      assert.equal(a.attachments[0].index,0);
      assert.equal(await (await originalFile(key,0)).text(),"KEEP_FILE");
      assert.equal(b.attachments[0].state,"ambiguous");
      const result=(await db.conversations.get(key)).summary.report;
      assert.equal(result.unlinked,0);
      assert.equal(result.groups.Links,1);
    }
  } finally {await z.close();}
});
