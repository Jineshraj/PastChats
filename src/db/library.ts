import Dexie, { liveQuery, type Table } from "dexie";
import { buildPage, packPage, unpackPage, PAGE } from "../core/search.ts";
import type { StructuredChat, StructuredPlatform } from "../core/parsers/structured.ts";
import type { SavedMessage } from "@/core/import";
import type { Preview } from "@/core/parsers/whatsapp";
import { ArchiveError, linkNames, matchAssets, report, type ArchiveMessage, type Asset, type Inventory, type Group } from "../core/archive.ts";
import { mergeReview, overlapMatcher, recoverable, type MergePlan } from "../core/merge.ts";
import { initialFolders, pathTo, planChange, type Action, type Conversation, type Folder, type Item, type ImportRecord } from "../core/library.ts";
import { ROWS } from "../core/backup.ts";
import { portableBudget } from "../core/portability.ts";

class ArchiveDB extends Dexie {
  bookmarks!: Table<{ conversationId: string; sequence: number }, [string, number]>;
  searchPages!: Table<{ conversationId:string; start:number; packed:string }, [string,number]>;
  folders!: Table<Folder, string>;
  conversations!: Table<Conversation, string>;
  messages!: Table<SavedMessage, [string, number]>;
  assets!: Table<Asset & { conversationId:string }, [string, number]>;
  files!: Table<{ conversationId:string; index:number; blob:Blob }, [string, number]>;
  constructor() {
    super("PastChatsDB");
    this.version(1).stores({
      folders: "id, parentId, platform",
      conversations: "id, parentId, platform, lastOpenedAt",
    });
    this.version(2).stores({ messages: "[conversationId+sequence]" });
    this.version(3).stores({
      assets: "[conversationId+index], [conversationId+group+index]",
      files: "[conversationId+index]",
    });
    this.version(4).stores({ bookmarks: "[conversationId+sequence]", searchPages:"[conversationId+start]" });
    // Older libraries predate new platform roots. Add only missing rows in
    // one serialized transaction, without a version bump or rewriting chats.
    this.on("ready", async () => {
      const roots=initialFolders();
      await this.transaction("rw",this.folders,async()=>{
        const existing=await this.folders.bulkGet(roots.map(r=>r.id));
        const missing=roots.filter((_,i)=>!existing[i]);
        if (missing.length) await this.folders.bulkAdd(missing);
      });
    },true);
    this.on("populate", tx => tx.table("folders").bulkAdd(initialFolders()));
  }
}

export const db = new ArchiveDB();

export const bookmarks = liveQuery(() => db.bookmarks.toCollection().primaryKeys());

export function setBookmark(id: string, sequence: number, save: boolean) {
  return db.transaction("rw", db.bookmarks, db.messages, async () => {
    if (!save) return db.bookmarks.delete([id, sequence]);
    if (!await db.messages.get([id, sequence])) throw Error("Message unavailable");
    await db.bookmarks.put({ conversationId: id, sequence });
  });
}

export function resultMessages(keys: [string, number][]) {
  return db.messages.bulkGet(keys);
}

// Search reads the original message metadata only. Never read blobs or probe codecs.
function messageRange(id: string, start: number, end: number) {
  return db.messages.where(":id").between([id, start], [id, end]).toArray();
}

export async function searchPage(id:string,start:number,end:number) {
  const stored = await db.searchPages.get([id,start]);
  if (stored) return unpackPage(start,stored.packed);
  const messages = await messageRange(id,start,end);
  if (messages.length !== end-start) throw Error("Archive changed");
  const page = buildPage(messages);
  const packed = packPage(page);
  // Legacy imports need no blocking database migration. Never recreate a
  // deleted chat's index, even when another tab deletes it mid-search.
  if (packed) await db.transaction("rw",db.conversations,db.searchPages,async ()=>{
    const chat = await db.conversations.get(id);
    if (chat?.summary && Math.min(start+PAGE,chat.summary.count)===end)
      await db.searchPages.put({conversationId:id,start,packed});
  }).catch(()=>{ /* Search still works when there's no room for a cache. */ });
  return page;
}

async function readLibrary(): Promise<Item[]> {
  return [...await db.folders.toArray(), ...await db.conversations.toArray()];
}

export const library = liveQuery(() =>
  db.transaction("r", db.folders, db.conversations, readLibrary)
);

export function applyAction(action: Action) {
  return db.transaction("rw", [db.folders, db.conversations, ...(action.type === "delete" ? [db.messages, db.assets, db.files, db.bookmarks, db.searchPages] : [])], async () => {
    const change = planChange(await readLibrary(), action);
    if ("remove" in change) {
      for (const id of change.remove) {
        await db.searchPages.where(":id").between([id,0], [id,Infinity]).delete();
        await db.bookmarks.where(":id").between([id, 0], [id, Infinity]).delete();
        await db.messages.where(":id").between([id, 0], [id, Infinity]).delete();
        await db.assets.where(":id").between([id, 0], [id, Infinity]).delete();
        await db.files.where(":id").between([id, 0], [id, Infinity]).delete();
      }
      await db.conversations.bulkDelete(change.remove);
      await db.folders.bulkDelete(change.remove);
      return;
    }
    const item = change.save;
    if (item.kind === "conversation") await db.conversations.put(item);
    else await db.folders.put(item);
    return item;
  });
}

export async function loadMessages(id: string, start: number, end: number) {
  const rows = await messageRange(id, start, end);
  // A decoder can reject an attachment after import. Refresh the metadata for
  // this page only, so reopening the chat agrees with the gallery and Health.
  const previews = rows.flatMap(row => row.attachments ?? []);
  if (previews.length) {
    const indexes = [...new Set(previews.map(a => a.index))];
    const current = await db.assets.bulkGet(indexes.map(index => [id,index]));
    const assets = new Map(current.map(a => [a?.index,a]));
    for (const a of previews) Object.assign(a,assets.get(a.index));
  }
  return rows;
}

export function changePerspective(id: string, perspective: string) {
  return db.conversations.update(id, { perspective });
}

export function galleryPage(id: string, group: Group, start: number) {
  return db.assets.where("[conversationId+group+index]").between([id,group,start], [id,group,Infinity]).limit(48).toArray();
}

// Never navigate outside this chat or use a filename as an identifier.
// Old archives have no source pointers. Read only small message pages on
// demand, and stop if the user leaves the gallery. No media blobs are read.
export async function gallerySource(id:string, asset:Asset, signal:AbortSignal) {
  if (!asset.references || signal.aborted) return;
  const link=asset.kind==="link";
  const attached=(row:SavedMessage)=>row.attachments?.some(a=>a.index===asset.index);
  if (asset.sourceSequence!==undefined) {
    const row=await db.messages.get([id,asset.sourceSequence]);
    if (!row) return;
    if (link) {
      if (row.telegram?.hasLink) return row.sequence;
      for (const url of linkNames(row.text)) if (url===asset.name) return row.sequence;
    } else if (attached(row)) return row.sequence;
  }
  // Each URL occurrence has its own gallery entry, even when the text is
  // repeated. Reconstruct its ordinal in import order, including Telegram
  // text links whose href was stored only in the gallery.
  let ordinal=link ? await db.assets.where("[conversationId+group+index]")
    .between([id,"Links",0],[id,"Links",asset.index]).count() : 0;
  for (let start=0;!signal.aborted;start+=256) {
    const rows=await messageRange(id,start,start+256);
    for (const row of rows) {
      if (!link) {
        if (attached(row)) return row.sequence;
        continue;
      }
      for (const url of linkNames(row.text)) {
        if (ordinal--===0) return url===asset.name ? row.sequence : undefined;
      }
      if (row.telegram?.hasLink) {
        const hidden=Math.max(1,row.telegram.spans?.filter(s=>s.style==="text_link").length ?? 0);
        if (ordinal<hidden) return row.sequence;
        ordinal-=hidden;
      }
    }
    if (rows.length<256) return;
  }
}

export async function originalFile(id: string, index: number) {
  const file = await db.files.get([id,index]);
  if (!file) throw Error("File is unavailable.");
  return file.blob;
}

export async function recordPlaybackFailure(id: string, index: number) {
  await db.transaction("rw", db.conversations, db.assets, async () => {
    const asset = await db.assets.get([id,index]);
    const chat = await db.conversations.get(id);
    const counts = chat?.summary?.report?.counts;
    if (asset?.state !== "available" || !counts || !chat) return;
    counts.available--;
    counts.unsupported++;
    await db.assets.update([id,index], { state:"unsupported" });
    await db.conversations.put(chat);
  });
}

const fileAssets = (inv:Inventory)=>inv.assets.filter(a=>a.kind!=="link" && a.state!=="missing" && a.state!=="ambiguous");
const chatAssets = (id:string)=>db.assets.where(":id").between([id,0],[id,Infinity]).toArray();

export async function previewMerge(id:string, incoming:ArchiveMessage[], inv:Inventory, signal:AbortSignal,
  progress:(percent:number,stage:string)=>void, preview:Preview):Promise<MergePlan> {
  const chat = await db.conversations.get(id);
  if (!chat || chat.platform!=="whatsapp") throw new ArchiveError("Destination conversation unavailable.");
  const count=chat.summary?.count ?? 0;
  const scan=overlapMatcher(incoming);
  let overlap=0;
  for (let i=Math.max(0,count-incoming.length);i<count;i+=PAGE) {
    signal.throwIfAborted();
    progress(Math.floor(100*i/count),"Checking overlap");
    overlap=scan(await messageRange(id,i,Math.min(count,i+PAGE)));
  }
  const recoveryIndexes=[...recoverable(await chatAssets(id),fileAssets(inv)).keys()];
  return {id,revision:chat.imports?.length ?? 0,count,overlap,recover:recoveryIndexes.length,recoveryIndexes,
    review:chat.summary ? mergeReview(chat.summary,preview,overlap) : undefined,
    last:incoming[overlap-1]?.text.slice(0,120),next:incoming[overlap]?.text.slice(0,120)};
}

// One transaction publishes all rows together or none. Each bulk write yields
// to the worker event loop so a cancellation can abort the active transaction.
export async function saveImport(name: string, parentId: string, preview: Preview, messages: ArchiveMessage[],
  signal: AbortSignal, progress: (percent: number, stage: string) => void,
  inventory: Inventory, read?: (asset: Asset, onBytes: (n:number)=>void) => Promise<Blob | null>, source?:ImportRecord,
  merge?:MergePlan, recover=false, platform:"whatsapp"|StructuredPlatform="whatsapp", emptyId?:string, excludeUnlinked=false) {
  const { samples, needsChoice, ...summary } = preview;
  if (needsChoice || summary.start === null || summary.count !== messages.length) throw Error("Invalid preview");
  return db.transaction("rw", [db.folders, db.conversations, db.messages, db.assets, db.files, db.searchPages], async () => {
    signal.throwIfAborted();
    // Recheck the pinned entry inside the write transaction in case another tab changed it.
    const previous=emptyId!==undefined ? await db.conversations.get(emptyId) : merge && await db.conversations.get(merge.id);
    if (emptyId!==undefined && (merge || recover || !source || source.skipped || !previous || previous.summary ||
      previous.imports?.length || previous.platform!==platform || previous.name!==name || previous.parentId!==parentId))
      throw new ArchiveError("The conversation changed or is no longer empty. Reopen it and check the destination.");
    if (merge && (!previous || (previous.imports?.length ?? 0)!==merge.revision ||
      (previous.summary?.count ?? 0)!==merge.count || !source || (source.skipped && source.skipped!==merge.overlap)))
      throw new ArchiveError("The destination changed. Choose the file again to refresh the merge preview.");
    const parent = await db.folders.get(previous?.parentId ?? parentId);
    if (parent?.platform !== platform || (merge && platform!=="whatsapp")) throw Error("Destination unavailable");
    const change = previous ? {save:previous} : planChange([parent], { type: "create", kind: "conversation", name, parentId });
    if (!("save" in change) || change.save.kind !== "conversation") throw Error("Invalid conversation");
    const conversationId = change.save.id;
    const old=previous ? await chatAssets(conversationId) : [];
    const start=merge?.count ?? 0;
    const skip=source?.skipped ?? 0;
    const targets=recover ? recoverable(old,fileAssets(inventory)) : new Map<number,Asset>();
    if (merge) {
      // Only regenerate references for rows actually appended. Preserve original
      // ZIP entry indexes until extraction has finished.
      messages=messages.slice(skip).map(({attachments,...row},i)=>({...row,sequence:start+i}));
      const files=fileAssets(inventory).map(a=>({...a,references:0}));
      inventory={...inventory,assets:matchAssets(messages,files,inventory.transcript)};
    }
    // Match against the complete file list first so excluding duplicate paths
    // never turns an ambiguous reference into a false match. Keep recoveries.
    if (excludeUnlinked && platform==="whatsapp") {
      const assets=inventory.assets.filter(a=>a.references || targets.has(a.index));
      inventory={...inventory,assets,fileBytes:assets.reduce((sum,a)=>sum+a.size,0)};
    }
    // The parsers share asset objects with the rows. Wait for timestamp sorting
    // and any WhatsApp overlap removal before recording the first occurrence.
    for (const row of messages) {
      for (const asset of row.attachments ?? []) asset.sourceSequence ??= row.sequence;
    }
    const appended:Asset[]=[];
    let written = 0;
    const sizeWeight = inventory.fileBytes ? 70 : 0;
    for (const asset of inventory.assets) {
      if (!read || asset.kind === "link" || asset.state === "missing" || asset.state === "ambiguous") {
        asset.index=old.length+appended.length;
        appended.push(asset);
        continue;
      }
      signal.throwIfAborted();
      // Keep the transaction active while zip.js checks and inflates ONE file.
      let blob;
      // Native stream cancellation can stall. Wake waitFor immediately and
      // throw inside the transaction so Dexie completes its rollback.
      let abort!: () => void;
      const interrupted = new Promise<never>((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once:true });
      });
      try {
        const extraction = read(asset, n => {
          progress(Math.floor(sizeWeight * (written+n) / Math.max(1,inventory.fileBytes)), "Extracting files");
        });
        blob = await Dexie.waitFor(Promise.race([extraction, interrupted]), 120000);
      } finally {
        signal.removeEventListener("abort",abort);
      }
      signal.throwIfAborted();
      const target=targets.get(asset.index);
      if (blob && target && source) {
        asset.index=target.index;
        // Recovery keeps the original reference, including legacy lookups.
        asset.sourceSequence=target.sourceSequence;
        asset.references+=target.references;
        source.recovered++;
        Object.assign(target,asset);
        await db.assets.put({...asset,conversationId});
      } else {
        asset.index=old.length+appended.length;
        appended.push(asset);
      }
      if (blob) await db.files.add({ conversationId, index:asset.index, blob });
      written += asset.size;
    }
    const size = 1000;
    for (let i=0; i<appended.length; i+=size) {
      signal.throwIfAborted();
      await db.assets.bulkAdd(appended.slice(i,i+size).map(asset=>({ ...asset, conversationId })));
    }
    if (merge && messages.length) {
      const first=Math.floor(start/PAGE)*PAGE;
      await db.searchPages.where(":id").between([conversationId,first],[conversationId,Infinity]).delete();
      const last=await db.messages.get([conversationId,start-1]);
      if (messages[0].timestamp!==null && last?.timestamp!=null)
        messages[0].startsDay=Math.floor(messages[0].timestamp/86400000)!==Math.floor(last.timestamp/86400000);
    }
    signal.throwIfAborted();
    const prior=previous?.summary;
    if (prior) {
      summary.count=start+messages.length;
      summary.start=prior.start;
      summary.end=prior.end;
      summary.unknown=prior.unknown;
      summary.system=prior.system;
      const names=new Set(prior.participants);
      for (const m of messages) {
        if (m.sender) names.add(m.sender);
        if (m.type==="system") summary.system++;
        if (m.type==="unknown") summary.unknown++;
        if (m.timestamp!==null) {
          summary.start=Math.min(summary.start ?? Infinity,m.timestamp);
          summary.end=Math.max(summary.end ?? -Infinity,m.timestamp);
        }
      }
      summary.participants=[...names];
      summary.warnings=[...new Set([...prior.warnings,...summary.warnings,"Imports are appended in source order. Dates can go backwards."])];
    }
    const assets=[...old,...appended];
    const combined=report({...inventory,assets,fileBytes:assets.reduce((n,a)=>n+a.size,0)});
    const saved={...change.save,updatedAt:Date.now(),imports:[...(previous?.imports ?? []),...(source?[source]:[])],
      summary:{...summary,report:combined}};
    // Check the actual post-recovery layout inside the same transaction.
    // A merge can complete a partially filled page from the previous import.
    const folders=pathTo(await db.folders.toArray(),parent).filter((f):f is Folder=>f.kind==="folder");
    const reserve=portableBudget(saved,folders,assets);
    for (let i=0;i<summary.count;i+=ROWS) {
      signal.throwIfAborted();
      progress(sizeWeight,"Checking backup capacity");
      const end=Math.min(summary.count,i+ROWS);
      const page:ArchiveMessage[]=i<start ? await messageRange(conversationId,i,Math.min(start,end)) : [];
      if (end>start) page.push(...messages.slice(Math.max(i-start,0),end-start));
      if (page.length!==end-i) throw new ArchiveError("Some existing messages are unavailable. Merge cancelled.");
      reserve(page);
    }
    for (let i = 0; i < messages.length; i += PAGE) {
      signal.throwIfAborted();
      const rows = messages.slice(i, i + PAGE).map(message => ({ ...message, conversationId }));
      await db.messages.bulkAdd(rows);
      if (!merge) {
        const packed = packPage(buildPage(rows));
        if (packed) await db.searchPages.add({conversationId,start:i,packed});
      }
      progress(sizeWeight + Math.floor((i + rows.length) * (100-sizeWeight) / messages.length), "Saving messages");
    }
    if (previous) await db.conversations.put(saved);
    else await db.conversations.add(saved);
    signal.throwIfAborted();
    return conversationId;
  });
}

// Nested saveImport transactions join this parent transaction. A quota
// failure, cancellation or failed capacity check rolls back every chosen chat.
export async function saveCollection(platform:StructuredPlatform, chats:StructuredChat[], name:string, parentId:string, file:{name:string;size:number},
  signal:AbortSignal, progress:(percent:number,stage:string)=>void, emptyId?:string) {
  if (!chats.length) throw new ArchiveError("Choose at least one chat.");
  if (emptyId!==undefined && chats.length!==1) throw new ArchiveError("Choose one chat for this conversation.");
  return db.transaction("rw",[db.folders,db.conversations,db.messages,db.assets,db.files,db.searchPages],async()=>{
    const ids:string[]=[];
    const at=Date.now();
    for (const chat of chats) {
      signal.throwIfAborted();
      const update=(percent:number,stage:string)=>progress(Math.floor((ids.length*100+percent)/chats.length),
        chats.length===1 ? stage : (ids.length+1)+" of "+chats.length+" · "+stage);
      const source={file:file.name,bytes:file.size,at,order:"YMD",transcript:chat.inventory.transcript,
        start:0,received:chat.messages.length,skipped:0,recovered:0};
      ids.push(await saveImport(chats.length===1 ? name : chat.name,parentId,chat.preview,chat.messages,
        signal,update,chat.inventory,chat.read,source,undefined,false,platform,emptyId));
    }
    signal.throwIfAborted();
    return ids;
  });
}

export async function recordMeasurements(id: string, elapsed: number, storageDelta?: number) {
  await db.conversations.update(id, { "summary.report.elapsed":elapsed, "summary.report.storageDelta":storageDelta });
}
