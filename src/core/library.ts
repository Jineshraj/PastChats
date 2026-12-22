import { platforms, platformIds, type Platform } from "./platforms.ts";
import type { ImportSummary } from "./import.ts";

interface Entry {
  id: string;
  name: string;
  platform: Platform;
  parentId: string;
  createdAt: number;
  updatedAt: number;
}
export type Folder = Entry & { kind: "platform" | "folder" };
export type Conversation = Entry & {
  imports?: ImportRecord[];
  kind: "conversation";
  favorite: boolean;
  lastOpenedAt: number;
  summary?: ImportSummary;
  perspective?: string;
};
export type ImportRecord = {
  file:string; bytes:number; at:number; order:string; transcript?:string;
  start:number; received:number; skipped:number; recovered:number;
};
export type Item = Folder | Conversation;
export type Action =
  | { type: "create"; kind: "conversation" | "folder"; parentId: string; name: string }
  | { type: "rename"; id: string; name: string }
  | { type: "move"; id: string; parentId: string }
  | { type: "delete"; id: string; count: number; reviewed?: string }
  | { type: "favorite" | "open"; id: string };

export function initialFolders(): Folder[] {
  return platformIds.map(platform => ({
    id: platform, parentId: "root", name: platforms[platform], kind: "platform",
    platform, createdAt: Date.now(), updatedAt: Date.now(),
  }));
}

export function pathTo(items: Item[], item?: Item): Item[] {
  const path: Item[] = [];
  while (item) {
    if (path.includes(item)) throw new Error("Circular folder path.");
    path.unshift(item);
    const parentId: string = item.parentId;
    item = items.find(i => i.id === parentId);
  }
  return path;
}

export function subtree(items: Item[], id: string) {
  const children = new Map<string, string[]>();
  for (const item of items) {
    if (!children.has(item.parentId)) children.set(item.parentId, []);
    children.get(item.parentId)!.push(item.id);
  }
  const ids = new Set([id]);
  for (const key of ids) {
    for (const child of children.get(key) ?? []) ids.add(child);
  }
  return ids;
}

export function destinations(items: Item[], item?: Item) {
  const excluded = item ? subtree(items, item.id) : new Set<string>();
  return items.filter((i): i is Folder => i.kind !== "conversation" &&
    (!item || (item.platform === i.platform && i.id !== item.parentId && !excluded.has(i.id))));
}

// Serializable snapshot for the confirmation dialog. Opening a chat or
// changing theme shouldn't invalidate the user's review.
export function deletionSnapshot(items:Item[], id:string) {
  const ids=subtree(items,id);
  return JSON.stringify(items.filter(i=>ids.has(i.id)).map(i=>[
    i.id,i.parentId,i.name,i.updatedAt,i.kind==="conversation" ? i.imports?.length : null,
  ]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}

type Change = { save: Item } | { remove: string[] };

export function planChange(items: Item[], action: Action): Change {
  const now = Date.now();
  const item = "id" in action ? items.find(i => i.id === action.id) : undefined;
  if (action.type !== "create" && (!item || item.kind === "platform")) {
    throw new Error("This entry is unavailable or protected.");
  }
  if (action.type === "delete") {
    const ids = subtree(items, action.id);
    if (action.count !== ids.size || (action.reviewed!==undefined && action.reviewed!==deletionSnapshot(items,action.id)))
      throw new Error("Contents changed. Reopen this dialog to review them.");
    return { remove: [...ids] };
  }
  if (action.type === "favorite" || action.type === "open") {
    if (item?.kind !== "conversation") throw new Error("Select a conversation.");
    return { save: action.type === "open" ? { ...item, lastOpenedAt: now } : { ...item, favorite: !item.favorite } };
  }
  const parentId = "parentId" in action ? action.parentId : item!.parentId;
  const parent = items.find(i => i.id === parentId);
  if (!parent || parent.kind === "conversation" ||
    (action.type === "move" && !destinations(items, item).includes(parent))) {
    throw new Error("Choose a valid destination within this platform.");
  }

  const name = "name" in action ? action.name.trim() : item!.name;
  if (!name) throw new Error("Enter a name.");
  const kind = action.type === "create" ? action.kind : item!.kind;
  const key = (s: string) => s.normalize("NFC").toLowerCase();
  if (kind === "folder" && items.some(i => i.kind === kind && i.id !== item?.id &&
    i.parentId === parentId && key(i.name) === key(name))) {
    throw new Error("A folder with this name already exists here.");
  }
  if (item) return { save: { ...item, parentId, name, updatedAt: now } };
  const entry = { id: crypto.randomUUID(), parentId, name, platform: parent.platform, createdAt: now, updatedAt: now };
  return { save: kind === "conversation"
    ? { ...entry, kind, favorite: false, lastOpenedAt: 0 }
    : { ...entry, kind: "folder" } };
}
