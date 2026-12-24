import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Virtualizer } from "@tanstack/react-virtual";

const prefix="pastchats-place:";
type Place={index:number; offset:number};

export function removeOldPositions(ids:Set<string>) {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(prefix) && !ids.has(key.slice(prefix.length))) localStorage.removeItem(key);
  } catch { /* Optional preference storage. */ }
}

export function useInitialPlace(id:string,count:number) {
  const [place]=useState<Place>(()=>{
    try {
      const value=JSON.parse(localStorage.getItem(prefix+id) ?? "null");
      if (Number.isSafeInteger(value?.index) && value.index>=0 && value.index<count && Number.isFinite(value.offset))
        return {index:value.index,offset:Math.max(0,value.offset)};
    } catch { /* Start at the beginning. */ }
    return {index:0,offset:0};
  });
  return place;
}

// Persist only the anonymous chat ID, top message sequence and intra-row offset.
// Never replace a good position with the temporary loading placeholders.
export function useReadingPosition(id:string, place:Place, element:RefObject<HTMLDivElement|null>,
  list:Virtualizer<HTMLDivElement,Element>, ready:boolean, jumping:boolean, layout:string) {
  const restoring=useRef(!jumping && (place.index>0 || place.offset>0));
  const previousLayout=useRef(layout);
  const latest=useRef(place);

  useLayoutEffect(()=>{
    const scroller=element.current!;
    let timer:number|undefined;
    let dirty=false;
    const save=()=>{
      if (!dirty) return;
      try { localStorage.setItem(prefix+id,JSON.stringify(latest.current)); } catch { /* Session only. */ }
      dirty=false;
    };
    function record() {
      if (restoring.current) return;
      const top=scroller.scrollTop;
      const row=list.getVirtualItems().find(r=>r.end>top);
      if (!row) return;
      latest.current={index:row.index,offset:Math.max(0,Math.round(top-row.start))};
      dirty=true;
      clearTimeout(timer);
      timer=window.setTimeout(save,200);
    }
    const interrupt=()=>{restoring.current=false;};
    scroller.addEventListener("wheel",interrupt,{passive:true});
    scroller.addEventListener("touchstart",interrupt,{passive:true});
    scroller.addEventListener("keydown",interrupt);
    scroller.addEventListener("scroll",record,{passive:true});
    window.addEventListener("pagehide",save);
    document.addEventListener("visibilitychange",save);
    return ()=>{
      scroller.removeEventListener("scroll",record);
      scroller.removeEventListener("wheel",interrupt);
      scroller.removeEventListener("touchstart",interrupt);
      scroller.removeEventListener("keydown",interrupt);
      window.removeEventListener("pagehide",save);
      document.removeEventListener("visibilitychange",save);
      clearTimeout(timer);
      save();
    };
  },[element,id,list]);

  useLayoutEffect(()=>{
    if (jumping) restoring.current=false;
    if (previousLayout.current!==layout) {
      previousLayout.current=layout;
      restoring.current=true;
      list.measure();
      list.scrollToIndex(latest.current.index,{align:"start"});
    }
    if (!restoring.current || !ready) return;
    // The first paint may still use estimated heights. Align again after
    // ResizeObserver has measured the real rows above the saved message.
    let frame=0, attempts=0, stable=0;
    const align=()=>{
      if (!restoring.current) return;
      const {index,offset}=latest.current;
      const row=list.getVirtualItems().find(item=>item.index===index);
      if (row) {
        const container=element.current!;
        const top=Math.min(container.scrollHeight-container.clientHeight,row.start+Math.min(offset,Math.max(0,row.size-1)));
        if (Math.abs(container.scrollTop-top)<=1) stable++;
        else {
          stable=0;
          list.scrollToOffset(top);
        }
      } else list.scrollToIndex(index,{align:"start"});
      if (stable>=2 || ++attempts>=8) restoring.current=false;
      else frame=requestAnimationFrame(align);
    };
    frame=requestAnimationFrame(align);
    return ()=>cancelAnimationFrame(frame);
  },[ready,jumping,layout,list,element]);
}
