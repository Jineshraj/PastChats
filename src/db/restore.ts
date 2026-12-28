import Dexie from "dexie";
import { BlobReader, ZipReader, type FileEntry } from "@zip.js/zip.js/lib/zip-core.js";
import { db } from "./library.ts";
import { extract, preflight } from "../core/zip.ts";
import { ArchiveError, checkHeader, report, storageCheck, type ArchiveMessage, type Asset } from "../core/archive.ts";
import { BACKUP_BYTES, BACKUP_MEMBERS, CHUNK, ROWS, MAX_JSON, check, checkManifest, checkRow, checkAsset, stored, sha256,
  type Manifest, type Progress, type Summary } from "../core/backup.ts";
import type { Conversation, Folder } from "../core/library.ts";
import { platformIds } from "../core/platforms.ts";

async function parse(blob:Blob) {
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await blob.arrayBuffer()),(key,value)=>{
    check(!["__proto__","constructor","prototype"].includes(key));
    return value;
  });
}
async function open(file:Blob,signal:AbortSignal) {
  const count=await preflight(file,{bytes:BACKUP_BYTES,entries:BACKUP_MEMBERS});
  const zip=new ZipReader(new BlobReader(file),{useWebWorkers:false,strictness:"strict",filenameValidation:"strict",
    checkLocalDirectory:true,checkLocalFilename:true,checkOverlappingEntry:true,maxAppendedDataSize:0});
  try {
    const entries=new Map<string,FileEntry>();
    let size=0;
    for await (const e of zip.getEntriesGenerator()) {
      signal.throwIfAborted();
      check(!e.directory && !e.encrypted && !e.symlink && !entries.has(e.filename) && e.compressionMethod===0 &&
        e.uncompressedSize===e.compressedSize && e.uncompressedSize<=MAX_JSON && entries.size<count &&
        (size+=e.uncompressedSize)<=file.size && (entries.size>0 || e.offset===0));
      entries.set(e.filename,e);
    }
    check(entries.size===count && entries.has("manifest.json") && entries.get("manifest.sha256")?.uncompressedSize===64);
    const catalog=await extract(entries.get("manifest.json")!,signal);
    const digest=await sha256(catalog);
    check(digest===await (await extract(entries.get("manifest.sha256")!,signal)).text());
    const manifest:Manifest=await parse(catalog);
    checkManifest(manifest);
    check(manifest.entries.length===count-2);
    return {zip,entries,manifest,digest};
  } catch (e) {
    await zip.close();
    throw e;
  }
}
type Source=Awaited<ReturnType<typeof open>>;

async function walk(source:Source,signal:AbortSignal,progress:Progress,write:boolean) {
  const {entries,manifest:m}=source;
  const summary:Summary={createdAt:m.createdAt,folders:m.folders.length,chats:m.chats.length,messages:0,files:0,bytes:0,bookmarks:0,required:0,
    scope:m.scope,contents:[]};
  if (!m.folders.length && !m.chats.length)
    throw new ArchiveError("This backup is empty. It contains no archived conversations or folders. Choose another backup.");
  const ids=new Map<string,string>(platformIds.map(id=>[id,id]));
  const occupied=new Set<string>();
  const key=(parent:string,name:string)=>parent+"/"+name.normalize("NFC").toLowerCase();
  // Preview the same naming rules that the write transaction rechecks.
  for (const entry of [...await db.folders.toArray(),...await db.conversations.toArray()])
    occupied.add(key(entry.parentId,entry.name));
  function relocate<T extends Folder | Conversation>(item:T) {
    const id=crypto.randomUUID(),parentId=ids.get(item.parentId)!;
    ids.set(item.id,id);
    let name=item.name;
    for (let n=1;occupied.has(key(parentId,name));n++) {
      const suffix=n===1?" (restored)":" (restored "+n+")";
      name=item.name.slice(0,200-suffix.length)+suffix;
    }
    occupied.add(key(parentId,name));
    if (!write) summary.contents.push({id:item.id,parentId:item.parentId,platform:item.platform,
      kind:item.kind,name:item.name,restoredName:name});
    return {...item,name,parentId,id};
  }
  for (const folder of m.folders) {
    signal.throwIfAborted();
    const relocated=relocate(folder);
    if (write) await db.folders.add(relocated);
  }
  let cursor=0,metadata=0;
  // External ZIP reads and Web Crypto promises must not let IndexedDB
  // auto-commit. Keep only the current bounded member in flight.
  function part(path:string,media:boolean) {
    signal.throwIfAborted();
    const spec=m.entries[cursor++],entry=entries.get(path);
    check(spec?.path===path && entry && spec.size===entry.uncompressedSize);
    if (!media) metadata+=spec.size;
    const read=async ()=>{
      const blob=await extract(entry,signal);
      check(await sha256(blob)===spec.sha256);
      signal.throwIfAborted();
      progress(Math.floor(99*cursor/m.entries.length),write?"Restoring verified records":"Verifying SHA-256 and records");
      return media ? blob : parse(blob);
    };
    return write ? Dexie.waitFor(read(),120000) : read();
  }
  for (const [i,{chat,assets:count,bookmarks}] of m.chats.entries()) {
    signal.throwIfAborted();
    const restored=relocate(chat);
    const conversationId=restored.id;
    const assets:Asset[]=[];
    for (let n=0;n<count;n+=ROWS) {
      const page:Asset[]=await part(i+"/assets/"+n,false);
      check(Array.isArray(page) && page.length===Math.min(ROWS,count-n));
      for (const a of page) {
        checkAsset(a,assets.length);
        check(a.sourceSequence===undefined || a.sourceSequence<(restored.summary?.count ?? 0));
        assets.push(a);
      }
      if (write) await db.assets.bulkAdd(page.map(a=>({...a,conversationId})));
    }
    let fileBytes=0;
    for (const a of assets) {
      if (!stored(a)) continue;
      summary.files++;
      fileBytes+=a.size;
      const parts:Blob[]=[];
      for (let n=0;n<a.size;n+=CHUNK) {
        const blob:Blob=await part(i+"/media/"+a.index+"/"+n,true);
        check(blob.size===Math.min(CHUNK,a.size-n));
        if (n===0 && a.state==="available") {
          const header=blob.slice(0,512).arrayBuffer();
          check(checkHeader(a,new Uint8Array(await (write ? Dexie.waitFor(header) : header)))==="available");
        }
        if (write) parts.push(blob);
      }
      check(a.size>0 || a.state==="unsupported");
      if (write) await db.files.add({conversationId,index:a.index,blob:new Blob(parts)});
    }
    const s=restored.summary;
    const length=s?.count ?? 0;
    let min=Infinity,max=-Infinity,unknown=0,system=0;
    const names=new Set<string>(s?.roster);
    const refs=new Uint32Array(count);
    for (let n=0;n<length;n+=ROWS) {
      const page:(ArchiveMessage & {refs:number[]})[]=await part(i+"/messages/"+n,false);
      check(Array.isArray(page) && page.length===Math.min(ROWS,length-n));
      const rows=page.map(({refs:links,...row},j)=>{
        checkRow(row,n+j);
        check(Array.isArray(links) && !("attachments" in row));
        if (row.timestamp!==null) {
          min=Math.min(min,row.timestamp);
          max=Math.max(max,row.timestamp);
        }
        if (row.type==="unknown") unknown++;
        if (row.type==="system") system++;
        if (row.sender) names.add(row.sender);
        if (links.length) row.attachments=links.map(index=>{
          check(Number.isInteger(index) && index>=0 && index<count && assets[index].kind!=="link");
          refs[index]++;
          return assets[index];
        });
        return {...row,conversationId};
      });
      if (write) await db.messages.bulkAdd(rows);
    }
    for (const a of assets) if (a.kind!=="link") check(a.references===refs[a.index]);
    if (s) {
      check(min===s.start && max===s.end && s.unknown===unknown && s.system===system &&
        s.participants.length===names.size && s.participants.every(p=>names.has(p)));
      const info=s.report;
      if (info || count) s.report=report({assets,fileBytes,transcript:info?.transcript,estimated:fileBytes});
    }
    let last=-1;
    for (let n=0;n<bookmarks;n+=ROWS) {
      const page:number[]=await part(i+"/bookmarks/"+n,false);
      check(Array.isArray(page) && page.length===Math.min(ROWS,bookmarks-n));
      for (const seq of page) {
        check(Number.isInteger(seq) && seq>last && seq<length);
        last=seq;
      }
      if (write) await db.bookmarks.bulkAdd(page.map(sequence=>({conversationId,sequence})));
    }
    summary.messages+=length;
    summary.bytes+=fileBytes;
    summary.bookmarks+=bookmarks;
    if (write) await db.conversations.add(restored);
  }
  check(cursor===m.entries.length);
  signal.throwIfAborted();
  summary.required=Math.ceil(summary.bytes*1.1+metadata*3+summary.messages*512+1024**2);
  return summary;
}

export async function verifyBackup(file:Blob,signal:AbortSignal,progress:Progress) {
  progress(0,"Checking backup format");
  const source=await open(file,signal);
  let summary:Summary;
  try { summary=await walk(source,signal,progress,false); }
  finally { await source.zip.close(); }
  const expected=source.digest;
  return {summary,async restore(estimate:StorageEstimate) {
    storageCheck(summary.required,estimate);
    signal.throwIfAborted();
    progress(0,"Opening verified backup");
    const fresh=await open(file,signal);
    try {
      if (fresh.digest!==expected) throw new ArchiveError("Backup changed after verification.");
      await db.transaction("rw",db.tables,()=>walk(fresh,signal,progress,true));
    } finally { await fresh.zip.close(); }
  }};
}
