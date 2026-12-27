import { useEffect } from "react";

// One transient history entry covers the drawer or the current native dialog.
// Reuse it when a sheet opens another dialog, and when a choice navigates away.
const marked=()=>history.state?.pastChatsOverlay===true;

export function useOverlayBack(ready:boolean, setMobile:(open:boolean)=>void, setActive:(id:string)=>void) {
  useEffect(()=>{
    if (!ready) return;
    const workspace=document.querySelector<HTMLElement>(".workspace")!;
    const dialog=()=>workspace.querySelector<HTMLDialogElement>("dialog[open]");
    let overlay=false;
    let unwinding=false;
    let frame=0;
    function sync() {
      if (unwinding) return;
      const open=!!dialog() || workspace.classList.contains("mobile-open");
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
      } else setMobile(false);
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
    window.addEventListener("popstate",back);
    return ()=>{
      observer.disconnect();
      children.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("popstate",back);
    };
  },[ready,setMobile]);

  return (id:string)=>{
    if (location.hash!=="#"+id) {
      if (marked()) history.replaceState({...history.state,pastChatsOverlay:false},"","#"+id);
      else location.hash=id;
    }
    setActive(id);
  };
}
