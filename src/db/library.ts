import Dexie, { liveQuery, type Table } from "dexie";
import { buildPage, packPage, unpackPage, PAGE } from "../core/search.ts";
import type { SavedMessage } from "@/core/import";
import type { Preview } from "@/core/parsers/whatsapp";
import { report, type ArchiveMessage, type Asset, type Inventory, type Group } from "../core/archive.ts";
import { initialFolders, planChange, type Action, type Conversation, type Folder, type Item } from "../core/library.ts";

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
    this.on("populate", tx => tx.table("folders").bulkAdd(initialFolders()));
  }
}

const db = new ArchiveDB();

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
    if (await db.conversations.get(id)) await db.searchPages.put({conversationId:id,start,packed});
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
  const previews = rows.flatMap(row => row.attachments ?? []).filter(a => a.state === "available");
  if (previews.length) {
    const indexes = [...new Set(previews.map(a => a.index))];
    const current = await db.assets.bulkGet(indexes.map(index => [id,index]));
    const unavailable = new Set(current.filter(a => a?.state === "unsupported").map(a => a!.index));
    for (const a of previews) if (unavailable.has(a.index)) a.state = "unsupported";
  }
  return rows;
}

export function changePerspective(id: string, perspective: string) {
  return db.conversations.update(id, { perspective });
}

export function galleryPage(id: string, group: Group, start: number) {
  return db.assets.where("[conversationId+group+index]").between([id,group,start], [id,group,Infinity]).limit(48).toArray();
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

// One transaction publishes all rows together or none. Each bulk write yields
// to the worker event loop so a cancellation can abort the active transaction.
export async function saveImport(name: string, parentId: string, preview: Preview, messages: ArchiveMessage[],
  signal: AbortSignal, progress: (percent: number, stage: string) => void,
  inventory: Inventory, read?: (asset: Asset, onBytes: (n:number)=>void) => Promise<Blob | null>) {
  const { samples, needsChoice, ...summary } = preview;
  if (needsChoice || summary.start === null || summary.count !== messages.length) throw Error("Invalid preview");
  return db.transaction("rw", [db.folders, db.conversations, db.messages, db.assets, db.files, db.searchPages], async () => {
    signal.throwIfAborted();
    const parent = await db.folders.get(parentId);
    if (parent?.platform !== "whatsapp") throw Error("Destination unavailable");
    const change = planChange([parent], { type: "create", kind: "conversation", name, parentId });
    if (!("save" in change) || change.save.kind !== "conversation") throw Error("Invalid conversation");
    const conversationId = change.save.id;
    let written = 0;
    const sizeWeight = inventory.fileBytes ? 70 : 0;
    for (const asset of inventory.assets) {
      if (!read || asset.kind === "link" || asset.state === "missing" || asset.state === "ambiguous") continue;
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
      if (blob) await db.files.add({ conversationId, index:asset.index, blob });
      written += asset.size;
    }
    const size = 1000;
    for (let i=0; i<inventory.assets.length; i+=size) {
      signal.throwIfAborted();
      await db.assets.bulkAdd(inventory.assets.slice(i,i+size).map(asset=>({ ...asset, conversationId })));
    }
    for (let i = 0; i < messages.length; i += PAGE) {
      signal.throwIfAborted();
      const rows = messages.slice(i, i + PAGE).map(message => ({ ...message, conversationId }));
      await db.messages.bulkAdd(rows);
      const packed = packPage(buildPage(rows));
      if (packed) await db.searchPages.add({conversationId,start:i,packed});
      progress(sizeWeight + Math.floor((i + rows.length) * (100-sizeWeight) / messages.length), "Saving messages");
    }
    signal.throwIfAborted();
    await db.conversations.add({ ...change.save, summary:{ ...summary, report:report(inventory) } });
    signal.throwIfAborted();
    return conversationId;
  });
}

export async function recordMeasurements(id: string, elapsed: number, storageDelta?: number) {
  await db.conversations.update(id, { "summary.report.elapsed":elapsed, "summary.report.storageDelta":storageDelta });
}
