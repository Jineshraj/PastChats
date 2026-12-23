import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Share2, X } from "lucide-react";
import { selectedText, sendText, type Selected } from "@/core/selection";

export function Selection({ selected, clear }:{selected:Map<number,Selected>; clear:()=>void}) {
  const [names,setNames] = useState(false);
  const [times,setTimes] = useState(false);
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const text = useMemo(()=>selectedText(selected.values(),names,times),[selected,names,times]);
  useEffect(()=>setStatus(""),[text]);
  async function send(share:boolean) {
    setBusy(true);
    try {
      const plain = !dialog.current?.open;
      if (plain) { setNames(false); setTimes(false); }
      setStatus(await sendText(plain ? selectedText(selected.values(),false,false) : text,share));
    } catch {
      if (!dialog.current?.open) dialog.current?.showModal();
      setStatus(share ? "Could not share. Try Copy or select the text below." : "Clipboard unavailable. Select and copy the text below.");
    } finally { setBusy(false); }
  }
  const show = ()=>{setStatus(""); dialog.current?.showModal();};
  return <div className="selection-tools">
    <strong>{selected.size} selected</strong>
    <button className="btn ml-auto" disabled={busy} onClick={()=>send(false)}><Copy/>Copy</button>
    <button className="btn" onClick={show}><Share2/>Share</button>
    <button title="Clear selection" onClick={clear}><X/></button>
    {status && <span role="status">{status}</span>}
    <dialog className="share-dialog" ref={dialog} aria-label="Share text">
      <div className="flex items-center justify-between"><h2>Share text</h2>
        <button title="Close" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <p>Review the text before sharing. Original messages can include names, filenames and links. No files are attached.</p>
      <div className="flex flex-wrap gap-4">
        <label><input type="checkbox" checked={names} onChange={e=>setNames(e.target.checked)}/>Sender</label>
        <label><input type="checkbox" checked={times} onChange={e=>setTimes(e.target.checked)}/>Timestamp</label>
      </div>
      <textarea readOnly spellCheck={false} aria-label="Selected text" dir="auto" value={text} onFocus={e=>e.target.select()}/>
      <p role="status">{status || "If device sharing is unavailable, Share copies the text to your clipboard. Other apps or synced devices may read it."}</p>
      <div className="flex justify-end gap-2">
        <button className="btn" disabled={busy} onClick={()=>send(false)}><Copy/>Copy</button>
        <button className="btn primary" disabled={busy} onClick={()=>send(true)}><Share2/>Share text</button>
      </div>
    </dialog>
  </div>;
}
