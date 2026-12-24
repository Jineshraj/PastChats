import { ArchiveError, type Asset, type ArchiveMessage, type Inventory } from "../archive.ts";
import type { ChatChoice } from "../import.ts";
import { transcriptLimit } from "../zip.ts";
import type { Preview } from "./whatsapp.ts";

export type StructuredChat={
  name:string;
  preview:Preview & {roster?:string[]};
  inventory:Inventory;
  messages:ArchiveMessage[];
  legacy?:boolean;
  read:(asset:Asset,onBytes:(n:number)=>void)=>Promise<Blob|null>;
};
export type StructuredPlatform="telegram"|"messenger"|"instagram";
type Progress=(percent:number,stage:string)=>void;
export type StructuredSource={
  platform:StructuredPlatform;
  catalog:ChatChoice[];
  prepare:(selection:number[],progress:Progress,repair?:boolean)=>StructuredChat[];
};

// Enforce one allocation budget across all JSON documents, including parts.
export function jsonReader() {
  let bytes=0,tokens=0;
  return async (file:Blob)=>{
    bytes+=file.size;
    if (bytes>transcriptLimit) throw new ArchiveError("JSON exceeds 32 MiB in total. Choose a shorter date range.");
    const text=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
    let quoted=false,depth=0;
    for (let i=0;i<text.length;i++) {
      const c=text[i];
      if (quoted && c==="\\") {i++;continue;}
      if (c==='"') quoted=!quoted;
      if (quoted) continue;
      if (c==="{" || c==="[") {depth++;tokens++;}
      if (c==="}" || c==="]") depth--;
      if (c===",") tokens++;
      if (depth>64 || tokens>4_000_000) throw new ArchiveError("JSON is too complex. Export fewer chats or a shorter date range.");
    }
    return JSON.parse(text) as unknown;
  };
}

export function collection(platform:StructuredPlatform,catalog:ChatChoice[],signal:AbortSignal,
  prepareChat:(i:number,limit:()=>void,track:()=>void,repair:boolean)=>StructuredChat):StructuredSource {
  return {platform,catalog,prepare(selection,progress,repair=true) {
    if (!selection.length || selection.length!==new Set(selection).size ||
        selection.some(i=>!Number.isSafeInteger(i) || !catalog[i]?.count))
      throw new ArchiveError("Select at least one non-empty conversation.");
    const total=selection.reduce((n,i)=>n+catalog[i].count,0);
    let done=0,references=0,bytes=0;
    const checkLimit=()=>{
      if (++references>250000) throw new ArchiveError("More than 250,000 attachments and links. Choose fewer chats.");
    };
    const track=()=>{
      if (done++%1024===0) {
        signal.throwIfAborted();
        progress(Math.floor(done*100/total),"Reading messages");
      }
    };
    return selection.map(i=>{
      const chat=prepareChat(i,checkLimit,track,repair);
      bytes+=chat.inventory.fileBytes;
      if (bytes>1024**3) throw new ArchiveError("Selected media exceeds 1 GiB. Choose fewer chats.");
      return chat;
    });
  }};
}
