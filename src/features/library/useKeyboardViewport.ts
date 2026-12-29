import { useEffect } from "react";

// Chrome can resize the layout via interactive-widget. Where the keyboard
// overlays the layout, position editable dialogs in the remaining space.
// Ignore pinch zoom and small changes from the browser's own toolbars.
export function useKeyboardViewport() {
  useEffect(()=>{
    const viewport=window.visualViewport;
    if (!viewport) return;
    function adjust() {
      const workspace=document.querySelector<HTMLElement>(".workspace");
      if (!workspace || !viewport) return;
      if (viewport.scale!==1 || innerHeight-viewport.height<100) {
        delete workspace.dataset.keyboard;
        workspace.style.removeProperty("--keyboard-top");
        workspace.style.removeProperty("--keyboard-space");
        return;
      }
      workspace.dataset.keyboard="";
      workspace.style.setProperty("--keyboard-top",viewport.offsetTop+6+"px");
      workspace.style.setProperty("--keyboard-space",Math.max(0,viewport.height-12)+"px");
    }
    viewport.addEventListener("resize",adjust);
    viewport.addEventListener("scroll",adjust);
    return ()=>{
      viewport.removeEventListener("resize",adjust);
      viewport.removeEventListener("scroll",adjust);
    };
  },[]);
}
