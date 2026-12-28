import { BlobReader, ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
import { db, originalFile } from "./library.ts";
import { ArchiveError } from "../core/archive.ts";
import { subtree, pathTo, type Folder, type Conversation } from "../core/library.ts";
import { BACKUP_BYTES, BACKUP_MEMBERS, CHUNK, ROWS, MAX_JSON, check, checkManifest, sha256, stored,
  assetPage, messagePage, jsonBlob, emptyBackup, type Manifest, type Progress } from "../core/backup.ts";

const tooLarge=()=>new ArchiveError("Backup exceeds the portable limits. Try individual conversations. Keep the original exports for oversized older chats.");

async function snapshot(scope:string) {
  return db.transaction("r",db.folders,db.conversations,db.bookmarks,db.assets,async ()=>{
    const items=[...await db.folders.toArray(),...await db.conversations.toArray()];
    const current=items.find(i=>i.id===scope);
    if (!current && scope!=="root") throw new ArchiveError("Backup selection no longer exists.");
    const selected=subtree(items,scope);
    for (const p of pathTo(items,current)) selected.add(p.id);
    const folders=items.filter((i):i is Folder=>i.kind==="folder" && selected.has(i.id));
    folders.sort((a,b)=>pathTo(items,a).length-pathTo(items,b).length);
    const chats:Manifest["chats"]=[];
    const marks=new Map<string,number[]>();
    for (const chat of items.filter((i):i is Conversation=>i.kind==="conversation" && selected.has(i.id))) {
      const id=chat.id;
      const keys=await db.bookmarks.where(":id").between([id,0],[id,Infinity]).primaryKeys();
      marks.set(id,keys.map(k=>k[1]));
      const assets=await db.assets.where(":id").between([id,0],[id,Infinity]).count();
      chats.push({chat,assets,bookmarks:keys.length});
    }
    return {folders,chats,marks};
  });
}

export async function exportBackup(scope:string,signal:AbortSignal,progress:Progress,handle?:FileSystemFileHandle) {
  progress(0,"Reading library");
  const {folders,chats,marks}=await snapshot(scope);
  if (!chats.some(({chat})=>chat.summary?.count)) throw new ArchiveError(emptyBackup);
  const manifest:Manifest={format:"PastChats",version:1,scope,createdAt:Date.now(),folders,chats,entries:[]};
  checkManifest(manifest);
  const parts:Blob[]=[];
  const output=await handle?.createWritable();
  let bytes=0;
  const stream=new WritableStream<Uint8Array>({
    async write(chunk) {
      signal.throwIfAborted();
      bytes+=chunk.byteLength;
      if (bytes>BACKUP_BYTES) throw tooLarge();
      if (output) await output.write(chunk as Uint8Array<ArrayBuffer>);
      else parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]));
    }
  });
  const zip=new ZipWriter(stream,{useWebWorkers:false,level:0,zip64:false});
  const units=chats.reduce((n,{chat,assets})=>n+(chat.summary?.count ?? 0)*256+assets*128+(chat.summary?.report?.storedBytes ?? 0),0);
  let done=0;
  async function add(path:string,data:Blob,weight:number) {
    signal.throwIfAborted();
    if (data.size>MAX_JSON || manifest.entries.length>=BACKUP_MEMBERS-2) throw tooLarge();
    manifest.entries.push({path,size:data.size,sha256:await sha256(data)});
    await zip.add(path,new BlobReader(data),{signal});
    done+=weight;
    progress(Math.min(98,Math.floor(done*98/Math.max(units,1))),"Writing backup");
  }
  try {
    for (const [i,{chat,assets}] of chats.entries()) {
      const id=chat.id;
      const files=[];
      for (let start=0;start<assets;start+=ROWS) {
        const rows=await db.assets.where(":id").between([id,start],[id,start+ROWS]).toArray();
        check(rows.length===Math.min(ROWS,assets-start));
        files.push(...rows.filter(stored));
        await add(i+"/assets/"+start,assetPage(rows),rows.length*128);
      }
      for (const file of files) {
        const blob=await originalFile(id,file.index);
        check(blob.size===file.size);
        for (let n=0;n<blob.size;n+=CHUNK) {
          const part=blob.slice(n,n+CHUNK);
          await add(i+"/media/"+file.index+"/"+n,part,part.size);
        }
      }
      const count=chat.summary?.count ?? 0;
      for (let start=0;start<count;start+=ROWS) {
        const rows=await db.messages.where(":id").between([id,start],[id,start+ROWS]).toArray();
        check(rows.length===Math.min(ROWS,count-start));
        await add(i+"/messages/"+start,messagePage(rows),rows.length*256);
      }
      const keys=marks.get(id)!;
      for (let start=0;start<keys.length;start+=ROWS)
        await add(i+"/bookmarks/"+start,jsonBlob(keys.slice(start,start+ROWS)),0);
      const current=await db.conversations.get(id);
      if (!current || current.imports?.length!==chat.imports?.length)
        throw new ArchiveError("Conversation changed while backing up. Please retry.");
    }
    progress(99,"Sealing manifest");
    const catalog=jsonBlob(manifest);
    if (catalog.size>MAX_JSON) throw tooLarge();
    await zip.add("manifest.json",new BlobReader(catalog),{signal});
    await zip.add("manifest.sha256",new BlobReader(new Blob([await sha256(catalog)])),{signal});
    await zip.close();
    signal.throwIfAborted();
    if (output) await output.close();
    else return new Blob(parts,{type:"application/zip"});
  } catch (error) {
    await output?.abort().catch(()=>{});
    throw error;
  }
}
