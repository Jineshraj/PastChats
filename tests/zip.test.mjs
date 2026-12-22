import { test } from "node:test";
import assert from "node:assert/strict";
import { openAsBlob } from "node:fs";
import { BlobReader, BlobWriter, ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
import { openZip } from "../src/core/zip.ts";
import { matchAssets, report, storageCheck, assetFor, checkHeader } from "../src/core/archive.ts";

const read = async name => openAsBlob("tests/fixtures/"+name+".zip");
const open = blob => openZip(blob,"auto",new AbortController().signal,()=>{});
async function synthetic(name,content) {
  const z = new ZipWriter(new BlobWriter(), {useWebWorkers:false});
  await z.add(name,new BlobReader(new Blob([content])));
  return z.close();
}

test("iOS nested transcript, duplicate basenames, missing references and CRC errors",async()=>{
  const z = await open(await read("Family"));
  try {
    assert.equal(z.transcript,"Family/_chat.txt");
    const assets = matchAssets(z.messages,z.assets,z.transcript);
    const at = i => z.messages[i].attachments[0];
    assert.equal(at(0).kind,"image");
    assert.equal(at(1).kind,"audio");
    assert.equal(at(2).kind,"video");
    assert.equal(at(3).kind,"sticker");
    assert.equal(at(5).name,"Family/Documents/notes.txt");
    assert.equal(at(6).state,"missing");
    assert.equal(at(7).state,"ambiguous");
    assert.equal(at(8).name,"Family/two/duplicate.jpg");
    for (const asset of z.assets) {
      const blob = await z.read(asset,()=>{});
      if (asset.name.endsWith("broken.jpg")) assert.equal(blob,null);
      else assert.equal(blob.size,asset.size);
    }
    assert.equal(at(9).state,"unsupported");
    assert.equal(at(10).state,"corrupt");
    assert.equal(at(11).state,"unsupported");
    assert.equal(at(13).state,"missing");
    const summary = report({assets,fileBytes:0,estimated:0});
    assert.equal(summary.groups.Links,2);
    assert.equal(summary.counts.corrupt,1);
    assert.equal(summary.counts.missing,2);
    assert.equal(summary.unlinked,1);
  } finally {await z.close();}
});

test("Android transcript and captioned file", async()=>{
  const z = await open(await read("Android"));
  assert.equal(z.preview.count,2);
  matchAssets(z.messages,z.assets,z.transcript);
  assert.equal(z.messages[0].attachments[0].name,"Chat/Media/photo.jpg");
  await z.close();
});

test("a non-chat TXT candidate remains readable and identical paths stay ambiguous", async()=>{
  const writer = new ZipWriter(new BlobWriter(), {useWebWorkers:false});
  const add = (name, text) => writer.add(name, new BlobReader(new Blob([text])));
  await add("_chat.txt","plain text attachment");
  await add("other.txt","31/01/26, 10:00 - Me: file.pdf (file attached)");
  const z = await open(await writer.close());
  try {
    assert.equal(z.transcript,"other.txt");
    assert.equal(await (await z.read(z.assets[0],()=>{})).text(),"plain text attachment");
    const files = [assetFor("file.pdf",0,10),assetFor("file.pdf",1,20)];
    matchAssets(z.messages,files,z.transcript);
    assert.equal(z.messages[0].attachments[0].state,"ambiguous");
    assert.ok(files.every(a=>!a.references));
  } finally { await z.close(); }
});

test("reject malformed directories, unsafe paths, missing transcript and excessive expansion",async()=>{
  await assert.rejects(open((await read("Android")).slice(0,-10)),/truncated|safety/);
  const android = await read("Android");
  await assert.rejects(open(new Blob([android,"trailing data"])),/truncated|safety/);
  const malformed = Buffer.from(await android.arrayBuffer());
  const directory = malformed.readUInt32LE(malformed.length - 6);
  malformed.writeUInt32LE(malformed.length + 1,directory + 20);
  await assert.rejects(open(new Blob([malformed])),/safety|verification/);
  await assert.rejects(open(await synthetic("../_chat.txt","not allowed")),/safety|verification/);
  await assert.rejects(open(await synthetic("notes.txt","not a chat")),/No readable/);
  await assert.rejects(open(await synthetic("large.txt","a".repeat(1024*1024))),/safety/);
});

test("preflight rejects insufficient space and a disguised HTML image has no preview",()=>{
  assert.throws(()=>storageCheck(5000,{usage:100,quota:510}), /Insufficient/);
  assert.equal(storageCheck(100,{usage:100,quota:300}),200);
  assert.equal(checkHeader(assetFor("image.jpg",1,50),new TextEncoder().encode("<html>")),"unsupported");
});

test("abort halts extraction before publishing",async()=>{
  const controller = new AbortController();
  const z = await openZip(await read("Android"),"auto",controller.signal,()=>{});
  controller.abort();
  await assert.rejects(z.read(z.assets[0],()=>{}), { name:"AbortError" });
  await z.close();
});

test("omitted media stays missing in the correct gallery even if a filename collides",()=>{
  const messages = ["<Media omitted>", "voice message omitted", "image omitted", "video omitted", "document omitted"]
    .map(text => ({text}));
  const coincidental = assetFor("voice message omitted",0,15);
  const assets = matchAssets(messages,[coincidental]);
  assert.equal(coincidental.references,0);
  assert.deepEqual(assets.slice(1).map(a=>a.group),["Media","Audio","Media","Media","Documents"]);
  assert.equal(report({assets,fileBytes:15,estimated:0}).counts.missing,5);
});

test("two ZIP members with exactly the same path keep independent original bytes",async()=>{
  // ZipWriter checks uniqueness. Create two equal-length names, then rename
  // the second in both its local and central directory headers.
  const writer = new ZipWriter(new BlobWriter(),{useWebWorkers:false});
  const add = (name, text) => writer.add(name,new BlobReader(new Blob([text])));
  await add("_chat.txt","31/01/26, 10:00 - Me: data/a.bin (file attached)");
  await add("data/a.bin","one");
  await add("data/b.bin","two");
  const bytes = Buffer.from(await (await writer.close()).arrayBuffer());
  for (let offset = bytes.indexOf("data/b.bin"); offset >= 0; offset = bytes.indexOf("data/b.bin",offset+10)) {
    bytes.write("data/a.bin",offset);
  }
  const z = await open(new Blob([bytes]));
  try {
    matchAssets(z.messages,z.assets,z.transcript);
    assert.ok(z.preview.warnings.some(w => w.includes("Duplicate file paths")));
    assert.equal(z.messages[0].attachments[0].state,"ambiguous");
    const values = [];
    for (const asset of z.assets) values.push(await (await z.read(asset,()=>{})).text());
    assert.deepEqual(values,["one","two"]);
  } finally { await z.close(); }
});

test("ZIP just over 1 GiB fails before any archive data is read",async()=>{
  let read=false;
  await assert.rejects(open({size:1024**3+1,slice(){read=true;throw Error("Unexpected read");}}),/1 GiB/);
  assert.equal(read,false);
});
