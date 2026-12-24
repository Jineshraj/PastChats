// Test-only comparison of synthetic libraries across isolated browser profiles.
export async function snapshot(page){
  return page.evaluate(async ()=>{
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open("PastChatsDB");
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
    });
    async function read(store,call) {
      return new Promise((resolve,reject)=>{
        const r=call(db.transaction(store).objectStore(store));
        r.onsuccess=()=>resolve(r.result);
        r.onerror=()=>reject(r.error);
      });
    }
    const rows=await read("conversations",s=>s.getAll());
    const results=[];
    for (const chat of rows) {
      const range=IDBKeyRange.bound([chat.id,0],[chat.id,Infinity]);
      const keys=await read("files",s=>s.getAllKeys(range));
      const media=[];
      for (const key of keys) {
        const {blob}=await read("files",s=>s.get(key));
        media.push(Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join(""));
      }
      const count=await read("messages",s=>s.count(range));
      const messages=[];
      for(let n=0;n<count;n+=512) {
        const batch=IDBKeyRange.bound([chat.id,n],[chat.id,n+512],false,true);
        const rows=await read("messages",s=>s.getAll(batch));
        const text=JSON.stringify(rows.map(({conversationId,attachments,...row})=>({
          ...row,refs:attachments?.map(a=>a.index) ?? [],
        })));
        const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
        messages.push(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join(""));
      }
      const bookmarks=(await read("bookmarks",s=>s.getAllKeys(range))).map(k=>k[1]);
      results.push({platform:chat.platform,name:chat.name,imports:chat.imports,media,count,messages,bookmarks});
    }
    db.close();
    return results.sort((a,b)=>a.name.localeCompare(b.name));
  });
}
