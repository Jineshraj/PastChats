import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { db, gallerySource } from "../src/db/library.ts";
import { matchAssets, assetFor } from "../src/core/archive.ts";
import { checkAsset } from "../src/core/backup.ts";

const signal=new AbortController().signal;

test("Gallery lookup respects attachment identity, chat boundaries, cancellation and legacy pages",async()=>{
  const id="legacy";
  const file={...assetFor("a/pic.png",0,10),references:2};
  const other={...assetFor("b/pic.png",1,10),references:1};
  await db.messages.bulkAdd(Array.from({length:540},(_,sequence)=>({
    conversationId:id,sequence,text:"",attachments:sequence===0?[other]:sequence===530 || sequence===531?[file]:[]
  })));
  await db.messages.add({conversationId:"elsewhere",sequence:0,text:"",attachments:[file]});
  assert.equal(await gallerySource(id,file,signal),530);
  assert.equal(await gallerySource(id,other,signal),0);
  assert.equal(await gallerySource(id,{...file,sourceSequence:0},signal),530);
  assert.equal(await gallerySource(id,{...file,references:0},signal),undefined);
  assert.equal(await gallerySource(id,file,AbortSignal.abort()),undefined);
  assert.throws(()=>checkAsset({...file,sourceSequence:-1},0));
});

test("Repeated URLs retain distinct occurrences and legacy Telegram text links resolve by order",async()=>{
  const id="urls";
  const name="https://example.invalid/guide";
  const rows=[{text:name+"."},{text:"Visit",telegram:{hasLink:true,spans:[{style:"text_link",start:0,end:5}]}},{text:name}]
    .map((row,sequence)=>({...row,sequence,conversationId:id}));
  const [first,last]=matchAssets(rows,[]);
  assert.equal(first.sourceSequence,0);
  assert.equal(last.sourceSequence,2);
  await db.messages.bulkAdd(rows);
  const links=[first,{...first,name:"https://example.invalid/hidden",sourceSequence:1},last]
    .map((asset,index)=>({...asset,index,conversationId:id}));
  await db.assets.bulkAdd(links);
  for (const link of links) {
    assert.equal(await gallerySource(id,link,signal),link.index);
    assert.equal(await gallerySource(id,{...link,sourceSequence:undefined},signal),link.index);
  }
});
