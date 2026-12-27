import { platforms } from "../platforms.ts";
import { ArchiveError, addLinks, assetFor, basename, cleanPath, omittedAsset, type ArchiveMessage, type Asset } from "../archive.ts";
import { extract, messageLimit, readAsset, transcriptLimit, type ChatZip } from "../zip.ts";
import { collection, jsonReader, type StructuredChat } from "./structured.ts";

type Entry=ChatZip["entries"][number];
type Dict=Record<string,unknown>;
type Part={number:number; path:string; title:string; names:string[]; thread:string; rows:unknown[]};
type Thread={dir:string; parts:Part[]; count:number};
const object=(v:unknown):v is Dict=>!!v && typeof v==="object" && !Array.isArray(v);
const str=(v:unknown)=>typeof v==="string"?v:"";
const partName=/^message_([1-9]\d{0,5})\.json$/i;
const unsupported=()=>new ArchiveError("Choose Messenger or Instagram message_1.json, numbered JSON parts or a messages ZIP. HTML and separate encrypted storage downloads are unsupported.");
const decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});

// Some legacy exports escaped each UTF-8 byte as a Latin-1 character.
// Match complete byte sequences only, without re-encoding nearby Unicode.
export function repairLegacy(value:string) {
  if (!/[\u00c2-\u00f4]/.test(value)) return value;
  return value.replace(/(?:[\u00c2-\u00df][\u0080-\u00bf]|[\u00e0-\u00ef][\u0080-\u00bf]{2}|[\u00f0-\u00f4][\u0080-\u00bf]{3})+/g,run=>{
    try {return decoder.decode(Uint8Array.from(run,c=>c.charCodeAt(0)));}
    catch {return run;}
  });
}

export type MetaPlatform="messenger"|"instagram";
const mediaFields=[["photos","image"],["videos","video"],["audio_files","audio"],["files","document"],["gifs","image"]] as const;

// The message schema and filenames overlap. Never infer an app from free
// text or a shared URL. A wrapper hint is weaker than a named activity root.
function activity(path:string):MetaPlatform|undefined {
  if (/(?:^|\/)your_instagram_activity\/messages\//i.test(path)) return "instagram";
  if (/(?:^|\/)your_facebook_activity\/messages\//i.test(path)) return "messenger";
}
function origin(entry:Entry) {
  const path=cleanPath(entry.filename);
  const wrapper=path.split("/")[0];
  return activity(path) ?? (/^instagram(?:$|[-_])/i.test(wrapper)?"instagram":
    /^facebook(?:$|[-_])/i.test(wrapper)?"messenger":undefined);
}

function metaEntries(zip:ChatZip) {
  // Recognize a normal account layout or a repacked thread folder. Never
  // scan arbitrary account JSON, even if it contains a messages property.
  const standard:Entry[]=[], standalone:Entry[]=[];
  for (const e of zip.entries) {
    const path=cleanPath(e.filename);
    if (!partName.test(basename(path))) continue;
    const dirs=path.split("/").slice(0,-1);
    if (/(?:^|\/)(?:inbox|archived_threads|filtered_threads|message_requests|other_threads|spam)\/[^/]+\/message_\d+\.json$/i.test(path))
      standard.push(e);
    else if (dirs.length<=2 && !dirs.some(d=>/^(?:files|photos|videos|audio_files|lists|profile_pictures|personal_information|contacts|posts)$/i.test(d)))
      standalone.push(e);
  }
  return standard.length ? standard : standalone;
}
export function metaFormats(zip:ChatZip):MetaPlatform[] {
  const entries=metaEntries(zip);
  if (!entries.length) return [];
  const formats=new Set(entries.map(origin));
  if (formats.has(undefined)) return ["messenger","instagram"];
  return [...formats].filter((p):p is MetaPlatform=>!!p);
}

function looseFormat(parts:Part[]) {
  const hints=new Set<MetaPlatform>();
  for (const part of parts) {
    for (const row of part.rows) {
      if (!object(row)) continue;
      for (const [field] of mediaFields) {
        const items=row[field];
        if (!Array.isArray(items)) continue;
        for (const item of items) {
          const hint=activity(str(object(item)?item.uri:item));
          if (hint) hints.add(hint);
        }
      }
    }
  }
  if (hints.size>1) throw new ArchiveError("These files refer to different apps. Select parts from one conversation.");
  return [...hints][0];
}

export const isMeta=(data:unknown)=>object(data) && Array.isArray(data.messages) &&
  (Array.isArray(data.participants) || typeof data.thread_path==="string" ||
    data.messages.some(row=>object(row) && "timestamp_ms" in row && "sender_name" in row));

function partOf(data:unknown,path:string):Part {
  if (!object(data) || !isMeta(data) || !Array.isArray(data.messages)) throw unsupported();
  const names=Array.isArray(data.participants)?data.participants.map(p=>str(object(p)?p.name:p)).filter(Boolean):[];
  return {number:Number(partName.exec(basename(path))?.[1] ?? 1),path,title:str(data.title),names,
    thread:cleanPath(str(data.thread_path)),rows:data.messages};
}

function title(part:Part,repair:boolean,label:string) {
  const name=part.title.trim() || part.names.slice(0,4).join(", ") || label+" chat";
  return (repair?repairLegacy(name):name).slice(0,200);
}

export async function openMeta(files:File[],signal:AbortSignal,platform?:MetaPlatform,zip?:ChatZip,decoded?:unknown,
  progress:(n:number,stage:string)=>void=()=>{}) {
  if (zip && !platform) throw new ArchiveError("Choose the app that created this ZIP.");
  const entries=zip?metaEntries(zip).filter(e=>!origin(e) || origin(e)===platform):[];
  const app=platform?platforms[platform]:"Messenger or Instagram";
  const count=zip?entries.length:files.length;
  if (!count || count>10000 || (!zip && count>1 && files.some(f=>!partName.test(f.name))))
    throw new ArchiveError("Choose numbered message_1.json, message_2.json and other parts from one conversation, or one messages ZIP.");
  const size=zip?entries.reduce((n,e)=>n+e.uncompressedSize,0):files.reduce((n,f)=>n+f.size,0);
  if (size>transcriptLimit) throw new ArchiveError(app+" JSON exceeds 32 MiB in total. Export a shorter date range or fewer chats.");
  const read=jsonReader();
  const groups=new Map<string,Thread>();
  let total=0;
  for (let i=0;i<count;i++) {
    signal.throwIfAborted();
    progress(Math.floor(100*i/count),"Reading "+app+" parts");
    const path=zip?cleanPath(entries[i].filename):files[i].name;
    let data:unknown;
    try {data=decoded!==undefined && i===0?decoded:await read(zip?await extract(entries[i],signal):files[i]);}
    catch(error) {
      signal.throwIfAborted();
      if (error instanceof ArchiveError) throw error;
      throw new ArchiveError("A message part is damaged or invalid UTF-8 JSON. Check the original files.");
    }
    const part=partOf(data,path);
    const key=zip && path.includes("/")?path.slice(0,path.lastIndexOf("/")):"";
    const group=groups.get(key)??{dir:key,parts:[],count:0};
    group.parts.push(part);
    group.count+=part.rows.length;
    total+=part.rows.length;
    if (total>messageLimit) throw new ArchiveError(app+" export exceeds 250,000 messages. Choose a smaller export.");
    groups.set(key,group);
  }
  if (!total) throw new ArchiveError("No messages found. Check the export date range.");
  const chats=[...groups.values()];
  for (const group of chats) {
    group.parts.sort((a,b)=>a.number-b.number);
    const first=group.parts[0];
    for (const [i,p] of group.parts.entries()) {
      if (i && group.parts[i-1].number===p.number)
        throw new ArchiveError("Duplicate message part number. Choose each part once or ZIP separate conversation folders.");
      if (p.thread && first.thread ? p.thread!==first.thread :
          !group.dir && i && (p.title!==first.title || !p.names.length ||
            JSON.stringify([...p.names].sort())!==JSON.stringify([...first.names].sort())))
        throw new ArchiveError("These message parts have different conversations. Keep each chat in its own folder in a ZIP.");
    }
  }
  if (!zip) platform??=looseFormat(chats[0].parts);
  if (!platform) return undefined; // Ask once for ambiguous standalone JSON.
  const label=platforms[platform];
  const lookup=new Map<string,Entry|null>();
  for (const entry of zip?.entries??[]) {
    const path=cleanPath(entry.filename);
    lookup.set(path,lookup.has(path)?null:entry);
  }
  return collection(platform,chats.map(c=>({name:title(c.parts[0],true,label),count:c.count})),signal,
    (i,limit,track,repair)=>normalize(label,chats[i],lookup,signal,limit,track,repair));
}

function mediaPath(uri:string,dir:string) {
  const path=cleanPath(uri);
  if (path.length>1024 || /[:\0-\x1f]/.test(path) || path.split("/").some(s=>!s || s==="." || s==="..")) return;
  // Messenger also exports a common sticker directory next to inbox.
  const shared=/(?:^|\/)(stickers_used\/[^/]+\.(?:png|webp|gif))$/i.exec(path);
  if (shared) {
    const root=dir.match(/^(.*?)(?:inbox|archived_threads|filtered_threads|message_requests|other_threads|spam)\/[^/]+$/i);
    if (root) return root[1]+shared[1];
  }
  // Match only below this thread. A wrapper folder or omitted export root
  // must not make a similarly named file in another chat eligible.
  const match=/(?:^|\/)((?:photos|videos|audio_files|audio|gifs|files|stickers|attachments)\/[^/]+)$/i.exec(path);
  if (!match) return;
  const prefix=path.slice(0,match.index);
  if (dir && prefix && prefix!==dir && !dir.endsWith("/"+prefix) && !prefix.endsWith("/"+dir)) return;
  return (dir?dir+"/":"")+match[1];
}

function normalize(label:string,chat:Thread,lookup:Map<string,Entry|null>,signal:AbortSignal,
  limit:()=>void,track:()=>void,repair:boolean):StructuredChat {
  const assets:Asset[]=[], messages:ArchiveMessage[]=[], warnings:string[]=[];
  const media=new Map<string,Asset>();
  let legacy=false, fileBytes=0, units=0, unknown=0, system=0, placeholders=0, start=Infinity, end=-Infinity;
  const text=(v:unknown)=>{
    const value=str(v), clean=repairLegacy(value);
    if (clean!==value) legacy=true;
    return repair?clean:value;
  };
  const first=chat.parts[0];
  const name=title(first,repair,label);
  text(first.title);
  const roster=[...new Set(chat.parts.flatMap(p=>p.names.map(text)))];
  const participants=new Set(roster);
  const missing=chat.parts.at(-1)!.number-chat.parts.length;
  if (missing) warnings.push("Missing numbered parts · "+missing+". This conversation may be incomplete.");
  function attach(row:ArchiveMessage,raw:unknown,label:string) {
    limit();
    const uri=object(raw)?str(raw.uri):str(raw);
    const key=mediaPath(uri,chat.dir);
    let a=key?media.get(key):undefined;
    if (!a) {
      const entry=key?lookup.get(key):undefined;
      if (key) {
        a=assetFor(key,assets.length,entry?.uncompressedSize??0);
        if (!entry) a.state=entry===null?"ambiguous":"missing";
        media.set(key,a);
        fileBytes+=a.size;
      } else a=omittedAsset(label+" omitted",assets.length)!;
      assets.push(a);
    }
    a.references++;
    (row.attachments??=[]).push(a);
  }

  // Higher-numbered files normally contain older history. Keep every row,
  // including identical repeats and messages with identical millisecond times.
  for (const part of [...chat.parts].reverse()) {
    for (const raw of part.rows) {
      track();
      if (!object(raw)) throw new ArchiveError("Invalid message. Check the original JSON files.");
      const original=typeof raw.timestamp_ms==="number"?String(raw.timestamp_ms):str(raw.timestamp_ms);
      const ms=/^-?\d{1,16}$/.test(original)?Number(original):NaN;
      const timestamp=Number.isSafeInteger(ms) && Math.abs(ms)<=8640000000000000?ms:null;
      const sender=text(raw.sender_name)||null;
      if (sender) participants.add(sender);
      const kind=str(raw.type).toLowerCase();
      const event=raw.is_unsent===true || raw.is_system_message===true || raw.call_duration!==undefined ||
        /^(?:system|admin|notification|subscribe|unsubscribe|call|videochat|changechatname|changechatimage|changechatcolor|changechatemoji|generic_admin_text)$/.test(kind);
      const row:ArchiveMessage={sequence:0,line:messages.length+1,type:timestamp===null?"unknown":event?"system":"text",
        sender,timestamp,originalTimestamp:timestamp===null?original:new Date(timestamp).toISOString(),
        prefix:"",ending:"",startsDay:false,text:text(raw.content)};
      if (raw.is_unsent===true && !row.text) row.text="[Message unsent]";
      if (!row.text && event) {
        const users=Array.isArray(raw.users)?raw.users.map(u=>text(object(u)?u.name:u)).filter(Boolean):[];
        const action=kind==="subscribe"?"Added":kind==="unsubscribe"?"Removed":
          raw.call_duration!==undefined?"Call":text(raw.type)||"System notification";
        row.text=[action,users.join(", ")].filter(Boolean).join(" · ");
      }
      if (object(raw.share)) {
        const link=str(raw.share.link);
        const caption=text(raw.share.share_text);
        if (caption && !row.text.includes(caption)) row.text=[row.text,caption].filter(Boolean).join("\n");
        if (/^https?:\/\/[^\s<>"']+$/i.test(link) && !row.text.includes(link)) row.text=[row.text,link].filter(Boolean).join("\n");
      }
      if (Array.isArray(raw.reactions) && raw.reactions.length) {
        if (raw.reactions.length>2048) throw new ArchiveError("More than 2,048 reactions on one message.");
        row.reactions=raw.reactions.map(r=>{
          if (!object(r) || !str(r.reaction)) throw new ArchiveError("Unsupported reaction format. Check the original JSON.");
          return {actor:text(r.actor)||"Unknown",reaction:text(r.reaction)};
        });
      }
      for (const [field,label] of mediaFields) {
        const items=raw[field];
        if (Array.isArray(items)) for (const media of items) attach(row,media,label);
      }
      if (raw.sticker) attach(row,raw.sticker,"sticker");
      if (!row.text && !row.attachments) {row.text="[Unsupported "+label+" message]";placeholders++;}
      if (timestamp===null) unknown++;
      else {start=Math.min(start,timestamp); end=Math.max(end,timestamp);}
      if (row.type==="system") system++;
      units+=row.text.length+(sender?.length??0);
      for (const r of row.reactions??[]) units+=r.actor.length+r.reaction.length+40;
      messages.push(row);
    }
  }
  if (!Number.isFinite(start)) throw new ArchiveError("A selected conversation has no valid timestamp_ms values. Use a standard "+label+" JSON export.");
  messages.sort((a,b)=>(a.timestamp??Infinity)-(b.timestamp??Infinity));
  let lastDay:number|undefined;
  messages.forEach((row,i)=>{
    row.sequence=i;
    if (row.timestamp!==null) {
      const day=Math.floor(row.timestamp/86400000);
      row.startsDay=day!==lastDay;
      lastDay=day;
    }
    addLinks(row.text,assets,limit,row.sequence);
  });
  if (unknown) warnings.push("Messages with invalid dates kept at the end · "+unknown);
  if (placeholders) warnings.push("Unsupported messages retained as placeholders · "+placeholders);
  if (legacy) warnings.push(repair?"Legacy text repaired. Check the preview.":"Original text encoding kept.");
  const samples=messages.slice(0,3).map(m=>({sender:m.sender,timestamp:m.timestamp,originalTimestamp:m.originalTimestamp,text:m.text.slice(0,300)}));
  const estimated=Math.ceil(fileBytes*1.1+units*6+messages.length*1024+assets.length*2048+4096);
  const transcript=first.path+(chat.parts.length>1?" · "+chat.parts.length+" parts":"");
  return {messages,name,legacy,inventory:{assets,fileBytes,estimated,transcript},
    preview:{roster,participants:[...participants],count:messages.length,order:"YMD",system,unknown,warnings,start,end,needsChoice:false,samples},
    async read(asset,onBytes) {
      const entry=lookup.get(asset.name);
      if (!entry) throw new ArchiveError("Media unavailable. Reopen the ZIP.");
      return readAsset(entry,asset,signal,onBytes);
    }};
}
