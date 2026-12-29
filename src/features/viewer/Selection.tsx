import { useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { Copy, Share2, X } from "lucide-react";
import { selectedText, sendText, type Selected } from "@/core/selection";

export type MessageActions = { copy:(row:Selected)=>void; share:(row:Selected)=>void };

export function Selection({selected,clear,ref}:{
  selected:Map<number,Selected>; clear:()=>void; ref:Ref<MessageActions>;
}) {
  const [single,setSingle]=useState<Selected>();
  const [names,setNames]=useState(false);
  const [times,setTimes]=useState(false);
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [manual,setManual]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const area=useRef<HTMLTextAreaElement>(null);
  const text=useMemo(()=>selectedText(single?[single]:selected.values(),names,times),[single,selected,names,times]);

  function reset() {
    setManual(false);
    setStatus("");
  }
  function show(row?:Selected) {
    reset();
    setSingle(row);
    setNames(false);
    setTimes(false);
    dialog.current?.showModal();
  }
  async function send(value:string,share:boolean,row?:Selected) {
    if (busy) return;
    setBusy(true);
    reset();
    try {
      const result=await sendText(value,share);
      setStatus(result);
    } catch {
      if (!dialog.current?.open) show(row);
      setManual(true);
      setStatus("Clipboard blocked. Use Copy again or copy the selected text manually.");
      requestAnimationFrame(()=>{
        area.current?.focus();
        area.current?.select();
      });
    } finally { setBusy(false); }
  }
  useImperativeHandle(ref,()=>({copy:row=>send(row.text,false,row),share:show}));
  return <>
    {selected.size>0 && <div className="selection-tools">
      <strong>{selected.size} selected</strong>
      <button className="btn ml-auto" disabled={busy} onClick={()=>send(selectedText(selected.values(),false,false),false)}><Copy/>Copy</button>
      <button className="btn" disabled={busy} onClick={()=>show()}><Share2/>Share</button>
      <button title="Clear selection" onClick={()=>{clear();reset();}}><X/></button>
      {status && !dialog.current?.open && <span role="status">{status}</span>}
    </div>}
    {!selected.size && status && !dialog.current?.open && <div className="copy-note" role="status">{status}
      <button title="Dismiss" onClick={reset}><X/></button></div>}
    <dialog className="share-dialog" ref={dialog} aria-label="Share text" onClose={()=>{reset();setSingle(undefined);}}>
      <div className="flex items-center justify-between"><h2>Share text</h2>
        <button title="Close" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <div className="share-content">
        <p>Text only. Check for names, filenames and links.</p>
        <div className="flex flex-wrap gap-4">
          <label><input type="checkbox" checked={names} onChange={e=>{reset();setNames(e.target.checked);}}/>Sender</label>
          <label><input type="checkbox" checked={times} onChange={e=>{reset();setTimes(e.target.checked);}}/>Timestamp</label>
        </div>
        <textarea ref={area} readOnly spellCheck={false} aria-label="Selected text" dir="auto" value={text} onFocus={e=>e.target.select()}/>
        <p role="status">{status || "If sharing fails, we’ll try to copy the text. Other apps and synced devices may read your clipboard."}</p>
      </div>
      <div className="share-actions flex justify-end gap-2">
        {manual && <button className="btn" onClick={()=>{area.current?.focus();area.current?.select();}}>Select all</button>}
        <button className="btn" disabled={busy} onClick={()=>send(text,false)}><Copy/>Copy</button>
        <button className="btn primary" disabled={busy} onClick={()=>send(text,true)}><Share2/>Share text</button>
      </div>
    </dialog>
  </>;
}
