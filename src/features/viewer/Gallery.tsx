import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import type { Asset, Group } from "@/core/archive";
import { galleryPage, gallerySource } from "@/db/library";
import { Attachment } from "./Attachment";

type Place={pages:number[]; top:number};
export type GalleryPositions=Map<string,Partial<Record<Group,Place>>>;

export function Gallery({id,group,count,show,positions}:{id:string;group:Group;count:number;show:(sequence:number)=>void;positions:GalleryPositions}) {
  const scroller=useRef<HTMLDivElement>(null);
  const [pages,setPages] = useState(()=>positions.get(id)?.[group]?.pages ?? [0]);
  const changing=useRef(false);
  const heading=useRef<HTMLElement>(null);
  const [assets,setAssets] = useState<Asset[]>([]);
  const [error,setError] = useState(false);
  const lookup=useRef<AbortController | null>(null);
  const [pending,setPending]=useState<number>();
  const [missing,setMissing]=useState<number>();
  // Save only small cursor stacks and offsets. Keep previews and blobs unmounted.
  useLayoutEffect(()=>{
    const node=scroller.current;
    if (!node || !assets.length) return;
    if (changing.current) {
      node.scrollTop=0;
      heading.current?.focus({preventScroll:true});
      changing.current=false;
    } else node.scrollTop=positions.get(id)?.[group]?.top ?? 0;
    return ()=>{
      positions.set(id,{...positions.get(id),[group]:{pages,top:node.scrollTop}});
    };
  },[assets,pages,positions,id,group]);
  function turn(next:number[]) {
    changing.current=true;
    setAssets([]);
    setPages(next);
  }
  async function locate(asset:Asset) {
    lookup.current?.abort();
    const request=new AbortController();
    lookup.current=request;
    setPending(asset.index);
    setMissing(undefined);
    const sequence=await gallerySource(id,asset,request.signal).catch(()=>undefined);
    if (request.signal.aborted) return;
    setPending(undefined);
    if (sequence===undefined) setMissing(asset.index);
    else show(sequence);
  }
  useEffect(() => {
    let ignore = false;
    setError(false);
    setPending(undefined);
    setMissing(undefined);
    setAssets([]);
    galleryPage(id,group,pages.at(-1)!).then(result => {
      if (!ignore) setAssets(result);
    }).catch(()=>{ if (!ignore) setError(true); });
    return () => { ignore=true; lookup.current?.abort(); };
  },[id,group,pages]);
  const pager=count>48 && !!assets.length && <>
    {pages.length>1 && <button className="btn" onClick={()=>turn(pages.slice(0,-1))}>Previous</button>}
    {count>48*pages.length && <button className="btn" onClick={()=>turn([...pages,assets.at(-1)!.index+1])}>Next</button>}
  </>;
  return <div className="gallery-scroll" ref={scroller}>
    <div className="gallery-head">
      <strong ref={heading} tabIndex={-1}>{group} · {count.toLocaleString()}
        {count>48 && <small>Page {pages.length} of {Math.ceil(count/48)}</small>}
      </strong>
      {pager}
    </div>
    {error ? <p role="alert">Could not load this section.</p> : !count ? <p>No {group.toLowerCase()} in this conversation.</p> :
      <div className={"gallery-grid " + (group === "Links" ? "links" : "")} key={pages.length}>
        {assets.map(a => <div className="gallery-card" key={a.index}>
          <Attachment id={id} asset={a}/>
          <div className="gallery-source">
            {a.kind !== "link" && <small>{a.name.includes("/") && a.name + " · "}{a.references ? a.references + (a.references === 1 ? " message" : " messages") : "Unlinked file"}</small>}
            {a.references>0 && <button className="accent" disabled={pending===a.index} onClick={()=>locate(a)}
              aria-label={a.references>1 ? "Show in chat, first reference" : "Show in chat"}>
              <MessageSquare/>{pending===a.index?"Locating…":"Show in chat"}
            </button>}
          </div>
          {missing===a.index && <p role="status">Couldn’t locate the original message.</p>}
        </div>)}
      </div>}
    {pager && <div className="gallery-foot">{pager}</div>}
  </div>;
}
