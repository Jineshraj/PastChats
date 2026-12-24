import { ArchiveError, addLinks, assetFor, basename, cleanPath, omittedAsset, styles,
  type ArchiveMessage, type Asset, type Inventory, type Span } from "../archive.ts";
import { extract, messageLimit, readAsset, transcriptLimit, type ChatZip } from "../zip.ts";
import type { Preview } from "./whatsapp.ts";

type RecordValue = Record<string,unknown>;
const object = (value:unknown):value is RecordValue => !!value && typeof value==="object" && !Array.isArray(value);
const str = (value:unknown) => typeof value==="string" ? value : "";
const id = (value:unknown) => typeof value==="number" && Number.isSafeInteger(value) && value>=0 ? value : undefined;
type Entry = ChatZip["entries"][number];
type SourceChat = {name:string; rows:unknown[]};
export type TelegramChat = {
  name:string; preview:Preview; messages:ArchiveMessage[]; inventory:Inventory;
  read:(asset:Asset,onBytes:(n:number)=>void)=>Promise<Blob|null>;
};
const invalid=()=>new ArchiveError("Choose a Telegram Desktop result.json with chat history. HTML and account-only exports cannot be imported.");

// Bound object allocation before JSON.parse. Only the transcript is decoded.
// Ignore braces, commas and escapes inside strings.
function decode(text:string):SourceChat[] {
  let quoted=false, depth=0, tokens=0;
  for (let i=0;i<text.length;i++) {
    const c=text[i];
    if (quoted && c==="\\") { i++; continue; }
    if (c==='"') quoted=!quoted;
    if (quoted) continue;
    if (c==="{" || c==="[") { depth++; tokens++; }
    if (c==="}" || c==="]") depth--;
    if (c===",") tokens++;
    if (depth>64 || tokens>4_000_000) throw new ArchiveError("Telegram JSON is too complex. Export fewer chats or a shorter date range.");
  }
  const root:unknown=JSON.parse(text);
  if (!object(root)) throw invalid();
  const chats:SourceChat[]=[];
  let count=0;
  function add(chat:unknown) {
    if (!object(chat) || !Array.isArray(chat.messages) ||
      !(typeof chat.name==="string" || typeof chat.type==="string" || id(chat.id)!==undefined)) throw invalid();
    if (chats.length>=10000) throw new ArchiveError("More than 10,000 chats. Choose a smaller Telegram export.");
    count+=chat.messages.length;
    if (count>messageLimit) throw new ArchiveError("Telegram export exceeds 250,000 messages. Choose a smaller export.");
    const name=str(chat.name).trim() || (chat.type==="saved_messages" ? "Saved Messages" : "Telegram chat "+(chats.length+1));
    chats.push({name:name.slice(0,200),rows:chat.messages});
  }
  if (Array.isArray(root.messages)) add(root);
  else for (const key of ["chats","left_chats"]) {
    const group=root[key];
    if (group===undefined) continue;
    const list=object(group)?group.list:group;
    if (!Array.isArray(list)) throw invalid();
    for (const chat of list) add(chat);
  }
  if (!count) throw invalid();
  return chats;
}

export function telegramEntries(zip:ChatZip) {
  return zip.entries.filter(e=>basename(cleanPath(e.filename)).toLowerCase()==="result.json");
}

export async function openTelegram(file:Blob, signal:AbortSignal, zip?:ChatZip) {
  const results=zip ? telegramEntries(zip) : [];
  if (zip && results.length!==1) throw new ArchiveError("Include exactly one result.json per Telegram ZIP.");
  const result=results[0];
  const transcript=result ? cleanPath(result.filename) : "result.json";
  if ((result?.uncompressedSize ?? file.size)>transcriptLimit)
    throw new ArchiveError("Telegram result.json exceeds 32 MiB. Export a shorter date range.");
  const base=transcript.slice(0,transcript.lastIndexOf("/")+1);
  const entries=new Map<string,Entry|null>();
  for (const entry of zip?.entries ?? []) {
    const path=cleanPath(entry.filename);
    if (!path.startsWith(base) || entry===result) continue;
    const relative=path.slice(base.length);
    entries.set(relative,entries.has(relative)?null:entry);
  }
  let chats:SourceChat[];
  try {
    const blob=result ? await extract(result,signal) : file;
    const text=new TextDecoder("utf-8",{fatal:true}).decode(await blob.arrayBuffer());
    signal.throwIfAborted();
    chats=decode(text);
  } catch(error) {
    signal.throwIfAborted();
    if (error instanceof ArchiveError) throw error;
    throw new ArchiveError("Cannot read Telegram result.json. Check for damaged ZIP data or invalid UTF-8 JSON.");
  }
  return {
    catalog:chats.map(({name,rows})=>({name,count:rows.length})),
    prepare(selection:number[],progress:(percent:number,stage:string)=>void) {
      if (!selection.length || selection.length!==new Set(selection).size ||
          selection.some(i=>id(i)===undefined || !chats[i]?.rows.length))
        throw new ArchiveError("Select at least one non-empty conversation.");
      const total=selection.reduce((n,i)=>n+chats[i].rows.length,0);
      let done=0,references=0,bytes=0;
      const checkLimit=()=>{
        if (++references>250000) throw new ArchiveError("More than 250,000 attachments and links. Choose fewer chats.");
      };
      const track=()=>{
        if (done++%1024===0) {
          signal.throwIfAborted();
          progress(Math.floor(done*100/total),"Reading Telegram messages");
        }
      };
      return selection.map(i=>{
        const chat=normalize(chats[i],entries,transcript,signal,checkLimit,track);
        bytes+=chat.inventory.fileBytes;
        if (bytes>1024**3) throw new ArchiveError("Selected media exceeds 1 GiB. Choose fewer chats.");
        return chat;
      });
    }
  };
}

// Encode the exported wall clock in UTC, like the existing WhatsApp reader.
// Fall back to epoch seconds when the local date is missing or malformed.
function time(row:RecordValue) {
  const date=str(row.date);
  const iso=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)?$/.exec(date);
  if (iso) {
    const ms=Date.parse(iso[1]+"Z");
    if (Number.isFinite(ms) && new Date(ms).toISOString().slice(0,19)===iso[1]) return ms;
  }
  const unix=row.date_unixtime;
  if ((typeof unix==="number" && Number.isSafeInteger(unix)) || /^-?\d{1,11}$/.test(str(unix))) {
    const ms=Number(unix)*1000;
    if (Math.abs(ms)<=8640000000000000) return ms;
  }
  return null;
}

function body(row:RecordValue) {
  // text_entities normally duplicates text. Never concatenate the two.
  const parts=Array.isArray(row.text) ? row.text :
    Array.isArray(row.text_entities) ? row.text_entities : [row.text ?? ""];
  let text="";
  const spans:Span[]=[], links:string[]=[];
  for (const part of parts) {
    if (typeof part==="string") { text+=part; continue; }
    if (!object(part) || typeof part.text!=="string") throw new ArchiveError("Unsupported Telegram text entity. Check the export before importing.");
    const start=text.length;
    text+=part.text;
    const style=part.type as Span["style"];
    if (styles.includes(style) && start<text.length) spans.push({style,start,end:text.length});
    if (spans.length>2048) throw new ArchiveError("Too many formatting spans in one Telegram message.");
    if (style==="text_link" && /^https?:\/\/[^\s<>"']+$/i.test(str(part.href))) links.push(str(part.href));
  }
  if (typeof row.text==="string" && row.text && text!==row.text) return {text:row.text,spans:[],links:[]};
  return {text,spans,links};
}

function serviceText(row:RecordValue) {
  const members=Array.isArray(row.members)?row.members.map(str).filter(Boolean).join(", "):"";
  const action=str(row.action).replaceAll("_"," ");
  return [str(row.actor),action || "Service message",str(row.title),members,
    id(row.message_id)!==undefined ? "#"+row.message_id : ""].filter(Boolean).join(" · ");
}

function normalize(chat:SourceChat, entries:Map<string,Entry|null>, transcript:string, signal:AbortSignal,
  checkLimit:()=>void, track:()=>void):TelegramChat {
  const messages:ArchiveMessage[]=[], assets:Asset[]=[];
  const participants=new Set<string>(), byId=new Map<number,ArchiveMessage|null>();
  const media=new Map<string,Asset>();
  const preview:Preview={count:chat.rows.length,participants:[],start:null,end:null,order:"YMD",
    needsChoice:false,warnings:[],unknown:0,system:0,samples:[]};
  let fileBytes=0, units=0, lastDay:number|undefined, unsupported=0;

  function attach(row:ArchiveMessage, value:string, label:string) {
    checkLimit();
    const path=cleanPath(value);
    // Exact export-relative references only. No basename matching, URLs,
    // directory traversal or account-level folders in a full export.
    const safe=path.length<=1024 && !/^[a-z]+:|[\0-\x1f]/i.test(path) &&
      !path.split("/").some(s=>!s || s===".." || s===".") &&
      !/^(?:profile_pictures|stories|lists|sessions|other_data|personal_information|contacts\.json)(?:\/|$)/i.test(path) &&
      !/^result\.json$/i.test(basename(path)) && !/^\(.*\)$/s.test(path);
    let asset=safe ? media.get(path) : undefined;
    if (!asset) {
      if (!safe) asset=omittedAsset(label+" omitted",assets.length)!;
      else {
        const entry=entries.get(path);
        asset=assetFor(path,assets.length,entry?.uncompressedSize ?? 0);
        if (!entry) asset.state=entry===null?"ambiguous":"missing";
        media.set(path,asset);
        fileBytes+=asset.size;
      }
      assets.push(asset);
    }
    asset.references++;
    (row.attachments??=[]).push(asset);
  }

  for (const raw of chat.rows) {
    track();
    if (!object(raw)) throw new ArchiveError("Invalid Telegram message record. Check the original export.");
    const timestamp=time(raw);
    const service=raw.type==="service" || !!raw.action;
    const sender=service ? null : str(raw.from) || str(raw.from_id) || "Unknown sender";
    if (sender) participants.add(sender);
    const {text,spans,links}=body(raw);
    const day=timestamp===null ? undefined : Math.floor(timestamp/86400000);
    const meta:NonNullable<ArchiveMessage["telegram"]>={id:id(raw.id),replyTo:id(raw.reply_to_message_id)};
    if (!service && spans.length) meta.spans=spans;
    const row:ArchiveMessage={
      sequence:messages.length,line:messages.length+1,telegram:meta,
      type:timestamp===null?"unknown":service?"system":"text",sender,
      text:service?[serviceText(raw),text].filter(Boolean).join("\n"):text,
      originalTimestamp:str(raw.date) || str(raw.date_unixtime) || String(id(raw.date_unixtime)??""),
      timestamp,startsDay:day!==undefined && day!==lastDay,prefix:"",ending:"",
    };
    if (timestamp!==null) {
      preview.start=Math.min(preview.start??Infinity,timestamp);
      preview.end=Math.max(preview.end??-Infinity,timestamp);
      lastDay=day;
    } else preview.unknown++;
    if (row.type==="system") preview.system++;
    if (meta.id!==undefined) byId.set(meta.id,byId.has(meta.id)?null:row);
    if (str(raw.photo)) attach(row,str(raw.photo),"image");
    const kind=str(raw.media_type);
    const label=/voice|audio/.test(kind)?"audio":/video|animation/.test(kind)?"video":kind==="sticker"?"sticker":"document";
    if (str(raw.file) || (kind && !raw.photo)) attach(row,str(raw.file),label);
    if (str(raw.contact_vcard)) attach(row,str(raw.contact_vcard),"document");
    if (!row.text && !row.attachments) {
      row.text="[Unsupported Telegram message]";
      unsupported++;
    }
    addLinks(row.text,assets,checkLimit);
    for (const href of links) {
      meta.hasLink=true;
      addLinks(href,assets,checkLimit);
    }
    units+=row.text.length+(sender?.length??0)+row.originalTimestamp.length;
    messages.push(row);
  }
  if (preview.start===null) throw new ArchiveError("A selected Telegram chat has no valid timestamps. Choose other chats or check the original export.");
  let unresolved=0;
  for (const row of messages) {
    const t=row.telegram!;
    if (t.replyTo===undefined) continue;
    const parent=byId.get(t.replyTo);
    if (parent) t.quote=[parent.sender?.slice(0,48),parent.text.slice(0,160)||"Attachment"].filter(Boolean).join(" · ");
    else unresolved++;
  }
  if (unresolved) preview.warnings.push(unresolved===1?"1 reply has no matching original.":unresolved+" replies have no matching original.");
  if (unsupported) preview.warnings.push(unsupported===1?"1 unsupported message kept as a placeholder.":unsupported+" unsupported messages kept as placeholders.");
  if (preview.unknown) preview.warnings.push(preview.unknown+(preview.unknown===1?" message":" messages")+" kept without a valid date.");
  preview.participants=[...participants];
  preview.samples=messages.slice(0,3).map(m=>({sender:m.sender,timestamp:m.timestamp,originalTimestamp:m.originalTimestamp,text:m.text.slice(0,300)}));
  const estimated=Math.ceil(fileBytes*1.1+units*6+messages.length*1024+assets.length*2048+4096);
  return {name:chat.name,messages,preview,inventory:{assets,fileBytes,transcript,estimated},
    async read(asset,onBytes) {
      const entry=entries.get(asset.name);
      if (!entry) throw new ArchiveError("Telegram media unavailable. Reopen the ZIP.");
      return readAsset(entry,asset,signal,onBytes);
    }};
}
