import { basename, cleanPath, type ArchiveMessage, type Asset } from "./archive.ts";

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
  last?:string; next?:string;
};
