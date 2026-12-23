import { ArchiveError, type Asset, type ArchiveMessage } from "./archive.ts";
import { BACKUP_BYTES, BACKUP_MEMBERS, CHUNK, MAX_JSON, ROWS, checkAsset, checkManifest,
  jsonBlob, assetPage, messagePage, stored, type Manifest } from "./backup.ts";
import type { Conversation, Folder } from "./library.ts";

function exceeds(reason:string):never {
  throw new ArchiveError("This chat would exceed the portable backup " + reason +
    ". Nothing was saved. Import the new export as a separate chat or choose a smaller export.");
}

// Reserve capacity for a single-chat v1 backup, including every possible
// bookmark. Measure pages with the writer's serializers. Never read media.
export function portableBudget(chat:Conversation, folders:Folder[], assets:Asset[]) {
  const count=chat.summary?.count ?? 0;
  const manifest:Manifest={format:"PastChats",version:1,scope:chat.id,createdAt:Date.now(),
    folders,chats:[{chat,assets:assets.length,bookmarks:count}],entries:[]};
  if (count>5_000_000 || assets.length>500_000 || folders.length>=20_000) exceeds("record limit");
  checkManifest(manifest);
  const pages=(n:number)=>Math.ceil(n/ROWS);
  let members=2+pages(count)*2+pages(assets.length);
  // Seven-digit sequence numbers plus commas and JSON array delimiters.
  let bytes=count*8+pages(count)*2;
  for (let i=0;i<assets.length;i++) {
    const asset=assets[i];
    checkAsset(asset,i);
    if (stored(asset)) {
      members+=Math.ceil(asset.size/CHUNK);
      bytes+=asset.size;
    }
  }
  if (members>BACKUP_MEMBERS) exceeds("entry limit");
  // Generated member names are short ASCII paths. Budget 192 bytes per
  // inventory record, 512 for ZIP headers and 64 KiB for later UI changes.
  const catalog=jsonBlob(manifest).size+members*192+65536+folders.length*1200;
  if (catalog>MAX_JSON) exceeds("manifest limit");
  bytes+=catalog+members*512+128;
  function reserve(size:number) {
    if (size>MAX_JSON) exceeds("16 MiB record page limit");
    bytes+=size;
    if (bytes>BACKUP_BYTES) exceeds("2 GiB size limit");
  }
  reserve(0);
  for (let i=0;i<assets.length;i+=ROWS) {
    const page=assets.slice(i,i+ROWS);
    // Playback may change available to unsupported after import.
    reserve(assetPage(page).size+2*page.length);
  }
  return (page:ArchiveMessage[])=>reserve(messagePage(page).size);
}
