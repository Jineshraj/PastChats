import { ArchiveError, assetFor, styles, type ArchiveMessage, type Asset } from "./archive.ts";
import type { Conversation, Folder } from "./library.ts";
import { platformIds } from "./platforms.ts";

export const CHUNK=4*1024**2, ROWS=512, MAX_JSON=16*1024**2;
// Stored-only PastChats files need room for metadata and chunk boundaries.
// These limits must never apply to compressed chat exports.
export const BACKUP_BYTES=2*1024**3, BACKUP_MEMBERS=32_768;
export const jsonBlob=(value:unknown)=>new Blob([JSON.stringify(value)]);
export const messagePage=(rows:(ArchiveMessage & {conversationId?:string})[]) =>
  jsonBlob(rows.map(({conversationId,attachments,...row})=>({
    ...row,refs:attachments?.map(a=>a.index) ?? [],
  })));
export const assetPage=(rows:(Asset & {conversationId?:string})[]) =>
  jsonBlob(rows.map(({conversationId,...asset})=>asset));
export type Progress=(percent:number,stage:string)=>void;
export type Manifest={
  format:"PastChats"; version:1; createdAt:number; scope:string;
  folders:Folder[]; chats:{chat:Conversation; assets:number; bookmarks:number}[];
  entries:{path:string; size:number; sha256:string}[];
};
export type BackupItem=Pick<Folder|Conversation,"id"|"name"|"parentId"|"kind"|"platform"> & {restoredName:string};
export type Summary={folders:number; chats:number; messages:number; files:number; bytes:number; bookmarks:number; required:number; createdAt:number;
  scope:string; contents:BackupItem[]};
export const emptyBackup="No archived messages in this selection. Choose a chat or folder with messages.";
export const largeDownload=128*1024**2;
export type BackupRequest=
  | {type:"export"; scope:string; handle?:FileSystemFileHandle}
  | {type:"verify"; file:File}
  | {type:"restore"|"cancel"};
export type BackupResponse=
  | {type:"progress"; percent:number; stage:string}
  | {type:"verified"; summary:Summary}
  | {type:"exported"; blob?:Blob}
  | {type:"restored"|"cancelled"}
  | {type:"error"; reason:string};

export async function sha256(blob:Blob) {
  const hash=await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}
export function check(ok:unknown):asserts ok {
  if (!ok) throw new ArchiveError("Backup verification failed. The archive is damaged or has invalid records.");
}
const number=(v:number)=>Number.isSafeInteger(v) && v>=0;
const text=(v:unknown)=>typeof v==="string";
const date=(v:number|null)=>v!==null && Number.isSafeInteger(v) && Math.abs(v)<=8640000000000000;
const strings=(v:string[])=>Array.isArray(v) && v.every(text);
const validId=(v:string)=>text(v) && /^[a-zA-Z0-9-]{1,100}$/.test(v);

export function checkManifest(m:Manifest) {
  check(m?.format==="PastChats");
  if (m.version!==1) throw new ArchiveError("Unsupported PastChats backup version.");
  check(number(m.createdAt) && Array.isArray(m.folders) && Array.isArray(m.chats) && Array.isArray(m.entries));
  check(m.folders.length+m.chats.length<=20000 && m.entries.length<=BACKUP_MEMBERS-2);
  const parents=new Map<string,string>(platformIds.map(p=>[p,p]));
  const ids=new Set<string>(["root",...platformIds]);
  function item(i:Folder|Conversation) {
    check(validId(i.id) && !ids.has(i.id) && text(i.name) && i.name.trim() && i.name.length<=200 &&
      platformIds.includes(i.platform) && parents.get(i.parentId)===i.platform && number(i.createdAt) && number(i.updatedAt));
    ids.add(i.id);
  }
  for (const f of m.folders) {
    check(f.kind==="folder");
    item(f);
    parents.set(f.id,f.platform);
  }
  for (const {chat:c,assets,bookmarks} of m.chats) {
    check(c.kind==="conversation" && typeof c.favorite==="boolean" && number(c.lastOpenedAt) &&
      (c.perspective===undefined || text(c.perspective)) && number(assets) && assets<=500000 && number(bookmarks));
    item(c);
    const s=c.summary;
    check(bookmarks<=(s?.count ?? 0));
    if (s!==undefined) {
      if (s.roster!==undefined) check((c.platform==="messenger" || c.platform==="instagram") && strings(s.roster));
      check(s && number(s.count) && s.count>0 && s.count<=5000000 && date(s.start) && date(s.end) &&
        s.start!<=s.end! && strings(s.participants) && strings(s.warnings) && number(s.unknown) && number(s.system) &&
        ["DMY","MDY","YMD"].includes(s.order) && (s.report?.transcript===undefined || text(s.report.transcript)));
    } else check(!assets);
    let end=0;
    if (c.imports!==undefined) {
      check(Array.isArray(c.imports));
      for (const r of c.imports) {
        check(text(r.file) && number(r.bytes) && number(r.at) && text(r.order) && number(r.start) && number(r.received) &&
          number(r.skipped) && r.received>=r.skipped && number(r.recovered) && r.start>=end &&
          (r.transcript===undefined || text(r.transcript)));
        end=r.start+r.received-r.skipped;
      }
      check(end<=(s?.count ?? 0));
    }
  }
  check(ids.has(m.scope));
  for (const entry of m.entries) check(text(entry.path) && number(entry.size) && entry.size<=MAX_JSON &&
    text(entry.sha256) && /^[0-9a-f]{64}$/.test(entry.sha256));
}

export function stored(a:Asset) {
  return a.kind!=="link" && (a.state==="available" || a.state==="unsupported");
}
export function checkAsset(a:Asset,index:number) {
  check(a.sourceSequence===undefined || number(a.sourceSequence));
  check(a.index===index && text(a.name) && a.name.length<=8192 && number(a.references) &&
    number(a.size) && a.size<=128*1024**2 && ["available","unsupported","corrupt","missing","ambiguous"].includes(a.state));
  if (a.kind==="link") {
    check(a.group==="Links" && /^https?:\/\//i.test(a.name) && a.state==="available" && a.size===0 && a.mime==="");
  } else if (a.state==="missing" && /^<?(media|image|video|audio|sticker|document|voice message) omitted>?$/i.test(a.name)) {
    check(["Media","Audio","Documents"].includes(a.group) && ["image","video","media","sticker","document","audio"].includes(a.kind)
      && a.size===0 && a.mime==="application/octet-stream");
  } else {
    const expected=assetFor(a.name,index,a.size);
    check(expected.kind===a.kind && expected.mime===a.mime && expected.group===a.group);
  }
}
export function checkRow(row:ArchiveMessage,sequence:number) {
  if (row.reactions!==undefined) {
    check(Array.isArray(row.reactions) && row.reactions.length<=2048);
    for (const r of row.reactions) check(r && text(r.actor) && text(r.reaction));
  }
  const t=row.telegram;
  if (t!==undefined) {
    check(t && typeof t==="object" && !Array.isArray(t) &&
      (t.id===undefined || number(t.id)) && (t.replyTo===undefined || number(t.replyTo)) &&
      (t.hasLink===undefined || typeof t.hasLink==="boolean") &&
      (t.quote===undefined || (text(t.quote) && t.quote.length<=240)));
    if (t.spans!==undefined) {
      check(Array.isArray(t.spans) && t.spans.length<=2048);
      let end=0;
      for (const span of t.spans) {
        check(span && styles.includes(span.style) && number(span.start) && number(span.end) &&
          span.start>=end && span.end>span.start && span.end<=row.text.length);
        end=span.end;
      }
    }
  }
  check(row.sequence===sequence && number(row.line) && text(row.text) && text(row.originalTimestamp) &&
    text(row.prefix) && text(row.ending) && typeof row.startsDay==="boolean" &&
    (row.sender===null || text(row.sender)) && ["unknown","system","text"].includes(row.type) &&
    (row.type==="unknown"?row.timestamp===null:date(row.timestamp)));
}
