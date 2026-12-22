import { useEffect, useState } from "react";
import type { Asset, Group } from "@/core/archive";
import { galleryPage } from "@/db/library";
import { Attachment } from "./Attachment";

export function Gallery({id,group,count}:{id:string;group:Group;count:number}) {
  const [pages,setPages] = useState([0]);
  const [assets,setAssets] = useState<Asset[]>([]);
  const [error,setError] = useState(false);
  useEffect(() => {
    let ignore = false;
    setAssets([]);
    galleryPage(id,group,pages.at(-1)!).then(result => {
      if (!ignore) setAssets(result);
    }).catch(()=>{ if (!ignore) setError(true); });
    return () => { ignore=true; };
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
          {a.kind !== "link" && <small>{a.name.includes("/") && a.name + " · "}{a.references ? a.references + (a.references === 1 ? " message" : " messages") : "Unlinked file"}</small>}
        </div>)}
      </div>}
  </div>;
}
