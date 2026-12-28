import { useEffect, useMemo, useRef, useState } from "react";
import { Download, HardDrive, LockKeyhole, Upload, X } from "lucide-react";
import { bytes } from "@/core/archive";
import { emptyBackup, largeDownload, type BackupRequest, type BackupResponse, type Summary } from "@/core/backup";
import { subtree, type Item } from "@/core/library";
import { BackupContents } from "./BackupContents";
import { chatDates, type LibraryInfo } from "@/core/libraryInfo";

type Props={items:Item[]; info:LibraryInfo; initial:string; bookmarks:number; close:()=>void};
type Picker={showSaveFilePicker?:(options:{suggestedName:string})=>Promise<FileSystemFileHandle>};
function filename(scope:"Library"|"Conversation"|"Folder") {
  const now=new Date();
  const pad=(n:number)=>String(n).padStart(2,"0");
  const date=[now.getFullYear(),pad(now.getMonth()+1),pad(now.getDate())].join("-");
  const time=[now.getHours(),now.getMinutes(),now.getSeconds()].map(pad).join("");
  return `PastChats-${scope}-${date}-${time}.pastchats.zip`;
}
const count=(n:number,label:string)=>n.toLocaleString()+" "+label+(n===1?"":"s");

function Storage({items,bookmarks}:{items:Item[]; bookmarks:number}) {
  const [estimate,setEstimate]=useState<StorageEstimate>();
  const chats=items.filter(i=>i.kind==="conversation");
  const messages=chats.reduce((n,c)=>n+(c.summary?.count ?? 0),0);
  const files=chats.reduce((n,c)=>n+(c.summary?.report?.storedBytes ?? 0),0);
  useEffect(()=>{navigator.storage?.estimate().then(setEstimate).catch(()=>{});},[items]);
  const {usage,quota}=estimate ?? {};
  return <section className="storage-panel">
    <div className="flex items-center gap-2"><HardDrive/><strong>Local storage · Full library</strong></div>
    {usage!==undefined && quota!==undefined && quota>0 ? <>
      <progress aria-label="Estimated site storage" value={usage} max={quota}/>
      <p>{bytes(usage)} used by this site · {bytes(Math.max(0,quota-usage))} estimated available</p>
    </> : <p>Storage estimate unavailable</p>}
    <div className="storage-numbers">
      {[[chats.length,"Chats"],[messages.toLocaleString(),"Messages"],[bytes(files),"Files"],[bookmarks,"Bookmarks"]].map(([v,k])=>
        <div key={k}><strong>{v}</strong><small>{k}</small></div>)}
    </div>
    <p>Browser storage can be cleared or evicted. Save backups outside this browser.</p>
  </section>;
}

export function BackupDialog({items,info,initial,bookmarks,close}:Props) {
  const ref=useRef<HTMLDialogElement>(null);
  const worker=useRef<Worker|null>(null);
  const [scope,setScope]=useState(initial);
  const selected=info.byId.get(scope);
  const missing=scope!=="root" && !selected;
  const category=scope==="root"?"Library":selected?.kind==="conversation"?"Conversation":"Folder";
  const [direct,setDirect]=useState(false);
  const [fileName,setFileName]=useState("");
  const {hasMessages,included,media}=useMemo(()=>{
    const ids=subtree(items,scope);
    let hasMessages=false,included=false,media=0;
    for (const item of items) {
      if (item.kind!=="conversation" || !item.summary?.count) continue;
      hasMessages=true;
      if (!ids.has(item.id)) continue;
      included=true;
      media+=item.summary.report?.storedBytes ?? 0;
    }
    return {hasMessages,included,media};
  },[items,scope]);
  const canStream="showSaveFilePicker" in window;
  const [summary,setSummary]=useState<Summary>();
  const [stage,setStage]=useState("");
  const [percent,setPercent]=useState(0);
  const [note,setNote]=useState("");
  const [error,setError]=useState("");
  const busy=!!stage;
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    if (!hasMessages) dialog.querySelector<HTMLInputElement>(".restore-pick input")?.focus();
    return ()=>{worker.current?.terminate(); dialog.close();};
  },[]);
  useEffect(()=>{
    if (summary) ref.current?.querySelector<HTMLElement>(".restore-summary")?.focus();
  },[summary]);
  function finish(message="",error="") {
    worker.current?.terminate();
    worker.current=null;
    setSummary(undefined);
    setStage("");
    setNote(message);
    setError(error);
  }
  function cancel() {
    if (!busy) return close();
    setStage("Cancelling");
    worker.current?.postMessage({type:"cancel"});
  }
  function run(request:BackupRequest, downloadName?:string) {
    setNote(""); setError(""); setPercent(0); setStage("Starting");
    try {
      if (request.type!=="restore") {
        worker.current?.terminate();
        worker.current=new Worker("/app/backup-worker.js");
      }
      const w=worker.current!;
      w.onerror=w.onmessageerror=()=>finish("","The backup worker stopped. Reopen this dialog to retry.");
      w.onmessage=({data}:MessageEvent<BackupResponse>)=>{
        if (worker.current!==w) return;
        switch (data.type) {
          case "progress": setPercent(data.percent); setStage(data.stage); return;
          case "verified": setStage("");setSummary(data.summary);return;
          case "cancelled": return finish("Cancelled.");
          case "restored": return finish("Backup restored. Existing conversations were kept.");
          case "error": return finish("",data.reason);
          case "exported": {
            if (!data.blob) return finish("Backup saved to disk.");
            const url=URL.createObjectURL(data.blob);
            const a=document.createElement("a");
            a.download=downloadName ?? filename(category); a.href=url;
            try { a.click(); } finally { setTimeout(()=>URL.revokeObjectURL(url),30000); }
            return finish("Backup prepared. Check your downloads for the saved ZIP.");
          }
        }
      };
      w.postMessage(request);
    } catch {finish("","Could not start the backup worker. Try again.");}
  }
  async function create() {
    if (missing || !included) return;
    try {
      const name=filename(category);
      const handle=direct ? await (window as Picker).showSaveFilePicker!({suggestedName:name}) : undefined;
      run({type:"export",scope,handle},name);
    } catch (error) {
      if (!(error instanceof DOMException && error.name==="AbortError")) setError("Unable to choose a file. Try a regular download.");
    }
  }

  return <dialog className="backup-dialog" ref={ref} aria-labelledby="backup-title" onCancel={e=>{e.preventDefault();cancel();}}>
    <header className="flex justify-between items-center">
      <h2 id="backup-title">Backup &amp; storage</h2>
      <button title="Close" onClick={cancel}><X/></button>
    </header>
    <div className="backup-body">
      {!busy && !summary && <>
        <section>
          {!hasMessages && <p>No archived messages yet. Restore a backup or import a chat first.</p>}
          {hasMessages && <>
          <label>Back up<select value={scope} onChange={e=>{setScope(e.target.value);setNote("");setError("");}}>
            {missing && <option value={scope} disabled>Unavailable · choose another entry</option>}
            <option value="root">Full library</option>
            {items.map(item=><option key={item.id} value={item.id}>{info.path(item)} · {item.kind==="conversation"?"Chat":"Folder"}</option>)}
          </select></label>
          {selected && <p><strong><bdi>{selected.name}</bdi></strong> · {[info.numbers.get(scope),info.count(selected),selected.kind==="conversation" && chatDates(selected)].filter(Boolean).join(" · ")}</p>}
          <p>This ZIP is unencrypted. Keep it private.</p>
          {!missing && !included && <p role="status">{emptyBackup}</p>}
          {canStream && <label className="check"><input type="checkbox" checked={direct} onChange={e=>setDirect(e.target.checked)}/>Write directly to disk for large backups</label>}
          {included && (direct ? <p>Streaming to your chosen file. Check free disk space before saving.</p> :
            <p role="status" className={media>=largeDownload?"memory-warning":undefined}>
              {media>=largeDownload && <strong>Large backup · at least {bytes(media)} of saved files. </strong>}
              Downloads build the full ZIP before saving. Large backups may exhaust phone memory.
              {media>=largeDownload && (canStream?" Choose direct writing or back up smaller groups.":" Back up smaller groups or use a computer.")}
            </p>)}
          </>}
          <div className="backup-actions flex flex-wrap gap-2">
            {hasMessages && <button className="btn primary" disabled={missing || !included} onClick={create}><Download/>{category==="Library"?"Back up full library":category==="Conversation"?"Back up this conversation":"Back up this folder"}</button>}
            <label className={"btn restore-pick"+(hasMessages?"":" primary")}><Upload/>Restore backup
              <input type="file" accept=".zip,application/zip" aria-label="Choose backup to restore" onChange={e=>{
                const file=e.target.files?.[0]; e.target.value="";
                if (file) { setFileName(file.name); run({type:"verify",file}); }
              }}/>
            </label>
          </div>
          <p>Chats stay in this browser profile at this site address. Before changing sites, back up your library here and restore it at the new address.</p>
          <p>Backups include parent folders, original messages, saved files, bookmarks and import history. Choose a .pastchats.zip file to review before restoring.</p>
          <p>Up to 2 GiB and 32,768 entries per backup, including metadata.{!hasMessages && " Keep unencrypted ZIPs private."}</p>
        </section>
      </>}
      {summary && !busy && <section className="restore-summary" tabIndex={-1} aria-label="Verified backup details">
        <strong>Verified backup · {new Date(summary.createdAt).toLocaleDateString()}</strong>
        <BackupContents summary={summary} file={fileName}/>
        <p>{count(summary.folders,"folder")} · {count(summary.chats,"chat")} · {count(summary.messages,"message")} · {count(summary.bookmarks,"bookmark")}</p>
        <p>{count(summary.files,"file")} ({bytes(summary.bytes)}) · estimated space needed {bytes(summary.required)}</p>
        <p>Restores new copies under the original platforms. Conflicting names receive a restored suffix. Nothing is overwritten.</p>
        <div className="flex gap-2">
          <button className="btn" onClick={()=>finish()}>Back</button>
          <button className="btn primary" onClick={()=>run({type:"restore"})}>Restore copies</button>
        </div>
      </section>}
      <p className="flex gap-2"><LockKeyhole/>SHA-256 checksums verify integrity, not authenticity. Only restore backups you trust.</p>
      <Storage items={items} bookmarks={bookmarks}/>
    </div>
    {(error || note || busy) && <div className="backup-feedback">
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      {busy && <>
        <span role="status">{stage} · {percent}%</span>
        <progress max={100} value={percent}/>
        <button className="btn" onClick={cancel}>Cancel</button>
      </>}
    </div>}
  </dialog>;
}
