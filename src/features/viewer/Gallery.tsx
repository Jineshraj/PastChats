import { useEffect, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import type { Asset, Group } from "@/core/archive";
import { galleryPage, gallerySource } from "@/db/library";
import { Attachment } from "./Attachment";

export function Gallery({id,group,count,show}:{id:string;group:Group;count:number;show:(sequence:number)=>void}) {
  const [pages,setPages] = useState([0]);
  const [assets,setAssets] = useState<Asset[]>([]);
  const [error,setError] = useState(false);
  const lookup=useRef<AbortController | null>(null);
  const [pending,setPending]=useState<number>();
  const [missing,setMissing]=useState<number>();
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
  return <div className="gallery-scroll">
    <div className="gallery-head">
      <strong>{group} · {count.toLocaleString()}</strong>
      {pages.length>1 && <button className="btn" onClick={()=>setPages(pages.slice(0,-1))}>Previous</button>}
      {assets.length>0 && count>48*pages.length && <button className="btn" onClick={()=>setPages([...pages,assets.at(-1)!.index+1])}>Next</button>}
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
  </div>;
}
