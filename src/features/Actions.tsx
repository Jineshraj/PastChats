import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Ellipsis, X } from "lucide-react";

// A native dialog keeps keyboard focus and the popup outside clipped virtual rows.
export function Actions({label,children,trigger,detail}:{label:string;children:ReactNode;trigger?:ReactNode;detail?:ReactNode}) {
  const sheet=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  const id=useId();
  const button=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    if (!open) return;
    const d=sheet.current!;
    const anchor=button.current!.getBoundingClientRect();
    d.showModal();
    const left=Math.max(8,Math.min(innerWidth-d.offsetWidth-8,anchor.right-d.offsetWidth));
    const top=anchor.bottom+6+d.offsetHeight<innerHeight ? anchor.bottom+6 : Math.max(8,anchor.top-d.offsetHeight-6);
    d.style.setProperty("--popup-x",left+"px");
    d.style.setProperty("--popup-y",top+"px");
  },[open]);
  return <>
    <button ref={button} className="actions-trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined}
      aria-label={label} title={label} onClick={event=>{
        event.currentTarget.focus({preventScroll:true});
        setOpen(true);
      }}>{trigger ?? <Ellipsis/>}</button>
    {open && <dialog className="action-sheet" id={id} ref={sheet} aria-label={label} onClose={()=>setOpen(false)}
      onClick={event=>{
        const d=event.currentTarget;
        const rect=d.getBoundingClientRect();
        if(event.target===d && (event.clientX<rect.left || event.clientX>rect.right ||
          event.clientY<rect.top || event.clientY>rect.bottom)) d.close();
      }}>
      <div className="sheet-heading"><strong>{label}</strong><button aria-label="Close actions" onClick={()=>sheet.current?.close()}><X/></button></div>
      {detail}
      <div className="sheet-items" onClickCapture={e=>{
        if ((e.target as Element).closest("button")) sheet.current?.close();
      }}>{children}</div>
    </dialog>}
  </>;
}
