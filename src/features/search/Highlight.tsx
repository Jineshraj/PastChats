import { useEffect, useState, type ReactNode } from "react";
import { fold, highlights } from "@/core/search";
import type { Span } from "@/core/archive";
import { db } from "@/db/library";

export function Highlight({ text, query, snippet = false, spans }: {
  text:string; query:string; snippet?:boolean; spans?:Span[];
}) {
  const ranges = query ? highlights(text,query,snippet ? 1 : 200) : [];
  const start = snippet ? Math.max(0,(ranges[0]?.[0] ?? 0)-55) : 0;
  const end = snippet ? Math.min(text.length,Math.max(start+150,(ranges[0]?.[1] ?? 0)+35)) : text.length;
  // Spans and query ranges are ordered UTF-16 offsets. A match can cross
  // several formatting boundaries without losing the original styling.
  let match=0;
  function segment(left:number,right:number) {
    const children:ReactNode[]=[];
    while (match<ranges.length && ranges[match][0]<right) {
      const [a,b]=ranges[match];
      if (a>left) children.push(text.slice(left,a));
      children.push(<mark key={a}>{text.slice(Math.max(left,a),Math.min(right,b))}</mark>);
      left=b;
      if (b>right) break;
      match++;
    }
    if (left<right) children.push(text.slice(left,right));
    return children;
  }
  const parts:ReactNode[]=[];
  let offset=start;
  for (const span of spans ?? []) {
    if (span.start>=end) break;
    if (span.end<=start) continue;
    if (offset<span.start) parts.push(segment(offset,span.start));
    parts.push(<span key={span.start} className={span.style}>{segment(Math.max(start,span.start),Math.min(end,span.end))}</span>);
    offset=span.end;
  }
  return <>{start>0 && "…"}{parts}{segment(offset,end)}{end<text.length && "…"}</>;
}

export function LinkMatch({id,index,query}:{id:string;index:number;query:string}) {
  const [name,setName]=useState("");
  useEffect(()=>{
    let active=true;
    db.assets.get([id,index]).then(asset=>{
      if (active && asset?.kind==="link") setName(asset.name);
    }).catch(()=>{ /* The conversation may have been removed. */ });
    return ()=>{active=false;};
  },[id,index]);
  return name && fold(name).includes(fold(query)) ?
    <bdi className="link-match"><Highlight text={name} query={query} snippet/></bdi> : null;
}
