import { useCallback, useEffect, useRef } from "react";

// One transient entry covers dialogs, the drawer and temporary reader modes.
// Reuse it when a sheet opens another dialog, and when a choice navigates away.
const marked=()=>history.state?.pastChatsOverlay===true;

export function useOverlayBack(ready:boolean, setMobile:(open:boolean)=>void, setActive:(id:string)=>void) {
  const reader=useRef<(()=>void) | null>(null);
  const refresh=useRef<(()=>void) | null>(null);
  const registerBack=useCallback((leave:()=>void)=>{
    reader.current=leave;
    refresh.current?.();
    return ()=>{
      reader.current=null;
      refresh.current?.();
    };
  },[]);
  function leaveReader() {
    if (!reader.current) return false;
    reader.current();
    return true;
  }
  useEffect(()=>{
    if (!ready) return;
    const workspace=document.querySelector<HTMLElement>(".workspace")!;
    const dialog=()=>workspace.querySelector<HTMLDialogElement>("dialog[open]");
    let overlay=false;
    let unwinding=false;
    let frame=0;
    function sync() {
      if (unwinding) return;
      const open=!!reader.current || !!dialog() || workspace.classList.contains("mobile-open");
      if (open && !marked()) history.pushState({...history.state,pastChatsOverlay:true},"");
      if (!open && marked() && overlay) {
        unwinding=true;
        history.back();
      }
      overlay=open;
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(sync);
    }
    function back() {
      // A close button consumed the history entry. A different dialog might
      // already be visible by the time the browser completes this traversal.
      if (unwinding) {
        unwinding=false;
        sync();
        return;
      }
      if (!overlay || marked()) return;
      overlay=false;
      const d=dialog();
      if (d) {
        // Route Back through the same cancellation handlers as Escape. In-flight
        // imports and backups must wait for the worker before disappearing.
        if (d.dispatchEvent(new Event("cancel",{cancelable:true}))) d.close();
      } else if (workspace.classList.contains("mobile-open")) setMobile(false);
      else reader.current?.();
      schedule();
    }
    // A sheet closes during click capture, before React opens its successor.
    // Defer removal until that transition has had a chance to complete.
    const observer=new MutationObserver(()=>dialog() || workspace.classList.contains("mobile-open") ? sync() : schedule());
    observer.observe(workspace,{attributes:true,attributeFilter:["open","inert"],subtree:true});
    // A dialog can also unmount without dispatching close (e.g. search results).
    const children=new MutationObserver(schedule);
    children.observe(workspace,{childList:true});
    children.observe(workspace.querySelector("main")!,{childList:true});
    refresh.current=()=>reader.current ? sync() : schedule();
    window.addEventListener("popstate",back);
    return ()=>{
      refresh.current=null;
      observer.disconnect();
      children.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("popstate",back);
    };
  },[ready,setMobile]);

  function visitEntry(id:string) {
    if (location.hash!=="#"+id) {
      if (marked()) history.replaceState({...history.state,pastChatsOverlay:false},"","#"+id);
      else location.hash=id;
    }
    setActive(id);
  }
  return {visitEntry,registerBack,leaveReader};
}
