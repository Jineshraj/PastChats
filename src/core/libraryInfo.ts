import type { Conversation, Item } from "./library.ts";
import { displayDate } from "./parsers/whatsapp.ts";
import { localDate } from "./time.ts";

export function messageCount(n:number) {
  return n.toLocaleString() + (n===1 ? " message" : " messages");
}

export function chatDates(chat:Conversation) {
  const summary=chat.summary;
  if (summary?.start==null || summary.end==null) return "";
  return (chat.platform==="instagram" ? localDate : displayDate).formatRange(summary.start,summary.end);
}

const key=(name:string)=>name.trim().normalize("NFC").toLowerCase();

// Display numbers distinguish even identical copies without changing their saved names.
// Only library metadata is needed. Never scan messages or load saved files here.
export function libraryInfo(items:Item[]) {
  const byId=new Map(items.map(i=>[i.id,i]));
  const counts=new Map<string,number>();
  const groups=new Map<string,Conversation[]>();
  const numbers=new Map<string,string>();
  const names=new Map<string,Map<string,Conversation[]>>();
  for (const item of items) {
    counts.set(item.parentId,(counts.get(item.parentId) ?? 0)+1);
    if (item.kind!=="conversation") continue;
    const name=key(item.name);
    const group=item.platform+":"+name;
    if (!groups.has(group)) groups.set(group,[]);
    groups.get(group)!.push(item);
    if (!names.has(item.parentId)) names.set(item.parentId,new Map());
    const siblings=names.get(item.parentId)!;
    if (!siblings.has(name)) siblings.set(name,[]);
    siblings.get(name)!.push(item);
  }
  for (const group of groups.values()) {
    if (group.length<2) continue;
    group.sort((a,b)=>a.createdAt-b.createdAt || a.id.localeCompare(b.id));
    group.forEach((chat,i)=>numbers.set(chat.id,(i+1)+" of "+group.length));
  }
  function count(item:Item) {
    if (item.kind==="conversation") return messageCount(item.summary?.count ?? 0);
    const n=counts.get(item.id) ?? 0;
    return n.toLocaleString()+(n===1?" item":" items");
  }
  function path(item:Item) {
    const parts=[item.name];
    let parent=byId.get(item.parentId);
    while (parent) {
      if (parts.length>items.length) throw new Error("Circular folder path.");
      parts.push(parent.name);
      parent=byId.get(parent.parentId);
    }
    const number=numbers.get(item.id);
    return parts.reverse().join(" / ")+(number?" · "+number:"");
  }
  function conflicts(folder:string,incoming:string[],except?:string) {
    const existing=names.get(folder);
    const seen=new Set<string>();
    const matches=new Set<string>();
    for (const name of incoming) {
      const normalized=key(name);
      if (seen.has(normalized) || existing?.get(normalized)?.some(chat=>chat.id!==except)) matches.add(normalized);
      seen.add(normalized);
    }
    return matches.size;
  }
  return {byId,numbers,count,path,conflicts};
}
export type LibraryInfo=ReturnType<typeof libraryInfo>;
