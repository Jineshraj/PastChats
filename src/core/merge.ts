import { basename, cleanPath, type ArchiveMessage, type Asset } from "./archive.ts";
import type { Preview } from "./parsers/whatsapp.ts";

// Occurrences matter. Only propose a contiguous suffix/prefix alignment.
// The failure table avoids quadratic comparisons on long runs of identical rows.
function equal(a:ArchiveMessage,b:ArchiveMessage) {
  return a.type===b.type && a.timestamp===b.timestamp && a.sender===b.sender &&
    a.originalTimestamp===b.originalTimestamp && a.prefix===b.prefix && a.text===b.text;
}
export function overlapMatcher(incoming:ArchiveMessage[]) {
  const failure = new Uint32Array(incoming.length);
  function advance(length:number,row:ArchiveMessage) {
    while (length && (length===incoming.length || !equal(row,incoming[length]))) length=failure[length-1];
    return incoming.length && equal(row,incoming[length]) ? length+1 : 0;
  }
  for (let i=1;i<incoming.length;i++) failure[i]=advance(failure[i-1],incoming[i]);
  let length=0;
  return (rows:ArchiveMessage[])=>{
    for (const row of rows) length=advance(length,row);
    return length;
  };
}

export function recoverable(old:Asset[], files:Asset[]) {
  const unique = new Map<string,Asset|null>();
  const key = (a:Asset)=>basename(cleanPath(a.name));
  for (const a of files) unique.set(key(a),unique.has(key(a))?null:a);
  const targets = new Map<number,Asset>();
  const occupied = new Set<string>();
  for (const a of old) {
    if (a.kind==="link") continue;
    const name = key(a);
    const file = unique.get(name);
    if (!file) continue;
    if (occupied.has(name)) targets.delete(file.index);
    else if (a.state==="missing" && a.kind===file.kind && a.mime===file.mime &&
      (cleanPath(a.name)===name || cleanPath(a.name)===cleanPath(file.name)) &&
      !/omitted>?$/i.test(a.name)) targets.set(file.index,a);
    occupied.add(name);
  }
  return targets;
}

export type MergePlan = {
  id:string; revision:number; count:number; overlap:number; recover:number;
  recoveryIndexes:number[];
  review?:ReturnType<typeof mergeReview>;
  last?:string; next?:string;
};

type Details=Pick<Preview,"participants"|"start"|"end">;
// Sender names are hints only. A single common sender may be the phone owner.
export function mergeReview(existing:Details, incoming:Details, overlap:number, savedName="",sourceFile="") {
  const key=(s:string)=>s.trim().normalize().toLowerCase();
  const old=new Set(existing.participants.map(key).filter(Boolean));
  const names=new Set(incoming.participants.map(key).filter(Boolean));
  let shared=0;
  for (const name of names) if (old.has(name)) shared++;
  const earlier=existing.end!==null && incoming.start!==null && incoming.start<existing.end;
  const reasons:string[]=[];
  if (!shared) reasons.push(old.size && names.size ? "No participant names match." : "There are too few names to compare.");
  else if (shared===1 && !overlap) reasons.push("Only one name matches. It could be yours.");
  if (!overlap && earlier) reasons.push("The incoming messages start before the last saved date and will be appended at the end.");
  const incomingName=sourceFile.replace(/\.(txt|zip)$/i,"").replace(/^WhatsApp Chat with /i,"");
  if (!overlap) {
    reasons.unshift("No matching messages at the end of the saved chat.");
    if (savedName && incomingName && key(savedName)!==key(incomingName))
      reasons.push("The export name differs from the saved chat.");
  }
  return {reasons,shared,start:existing.start,end:existing.end,names:existing.participants.slice(0,4),
    savedName,sourceFile,onlySaved:old.size-shared,onlyIncoming:names.size-shared};
}

// Only send file metadata across the worker boundary. The original ZIP indexes
// stay in the worker until extraction. Skipping a prefix can orphan more files.
export type UnlinkedFile={name:string;size:number;afterSkip:boolean;recoverable:boolean};
export function reviewFiles(files:Asset[],messages:ArchiveMessage[],merge?:MergePlan) {
  const overlap=merge?.overlap ?? 0;
  const retained=new Set<number>();
  if (overlap) for (let i=overlap;i<messages.length;i++)
    for (const asset of messages[i].attachments ?? []) retained.add(asset.index);
  const recovery=new Set(merge?.recoveryIndexes);
  return files.filter(a=>!a.references || (overlap && !retained.has(a.index)))
    .map(a=>({name:a.name,size:a.size,afterSkip:!!a.references,recoverable:recovery.has(a.index)}));
}

export function unlinkedFiles(files:UnlinkedFile[],skip:boolean,recover:boolean) {
  return files.filter(f=>(skip || !f.afterSkip) && !(recover && f.recoverable));
}

export function spaceWithout(estimate:number, excluded:UnlinkedFile[]) {
  return estimate-Math.floor(excluded.reduce((n,f)=>n+f.size,0)*1.1)-excluded.length*2048;
}
