import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Item } from "@/core/library";

const size=50;

// Bound both the main listing and each expanded branch, including Favorites.
// Keep native keyboard navigation and variable-height, wrapping row labels.
export function PagedItems({rows,children,label,active,initial,remember}:{
  rows:Item[]; children:(row:Item)=>ReactNode; label:string; active?:string[];
  initial?:number; remember?:(page:number)=>void;
}) {
  const [page,setPage]=useState(initial ?? 0);
  const index=active ? rows.findIndex(row=>active.includes(row.id)) : -1;
  const last=Math.ceil(rows.length/size)-1;
  const current=Math.max(0,Math.min(last,page));
  const parent=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if (index>=0) setPage(Math.floor(index/size));
  },[index,active?.at(-1)]);
  function change(next:number) {
    remember?.(next);
    setPage(next);
    parent.current?.scrollIntoView({block:"start"});
  }
  if (last<1) return rows.map(children);
  const controls=<div className="library-pages" role="group" aria-label={label+" pages"}>
    <button title="Previous items" disabled={!current} onClick={()=>change(current-1)}><ChevronLeft/></button>
    <select aria-label={label+" page"} value={current} onChange={e=>change(Number(e.target.value))}>
      {Array.from({length:last+1},(_,i)=><option key={i} value={i}>{i*size+1}–{Math.min((i+1)*size,rows.length)}</option>)}
    </select>
    <button title="Next items" disabled={current===last} onClick={()=>change(current+1)}><ChevronRight/></button>
  </div>;
  return <div className="paged-items" ref={parent}>
    {controls}
    {rows.slice(current*size,(current+1)*size).map(children)}
    {controls}
  </div>;
}
