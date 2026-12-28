import { useRef, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { platforms, platformIds, type Platform } from "@/core/platforms";
import { GuideInstructions } from "@/site/GuideInstructions";

function subscribe(change:()=>void) {
  window.addEventListener("online",change);
  window.addEventListener("offline",change);
  return ()=>{
    window.removeEventListener("online",change);
    window.removeEventListener("offline",change);
  };
}
const online=()=>navigator.onLine;
export function useOnline() {
  return useSyncExternalStore(subscribe,online,()=>false);
}

// Bundle the same instructions as the public guides in the offline workspace.
// Only the optional website link needs a connection.
export function ExportHelp({platform}:{platform?:Platform}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const body=useRef<HTMLDivElement>(null);
  const [selected,setSelected]=useState<Platform>(platform ?? "whatsapp");
  const connected=useOnline();
  return <>
    <p className="preview">
      <button onClick={()=>{
        setSelected(platform ?? "whatsapp");
        dialog.current?.showModal();
        body.current?.scrollTo(0,0);
      }}>{platform?platforms[platform]+" export guide":"How to export your chats"}</button>
    </p>
    <dialog className="export-help" ref={dialog} aria-labelledby="guide-heading">
      <header className="flex items-center justify-between">
        <h2 id="guide-heading">How to export your chats</h2>
        <button title="Close" onClick={()=>dialog.current?.close()}><X/></button>
      </header>
      <div className="guide-body" ref={body}>
        <select aria-label="Platform" value={selected} onChange={e=>setSelected(e.target.value as Platform)}>
          {platformIds.map(id=><option value={id} key={id}>{platforms[id]}</option>)}
        </select>
        <GuideInstructions platform={selected}/>
        {connected ? <p><a href={"/guides/"+selected+"/"} target="_blank" rel="noreferrer">Open {platforms[selected]} guide in a new tab</a></p>
          : <p role="status">Offline · These guides are included in the app.</p>}
      </div>
    </dialog>
  </>;
}
