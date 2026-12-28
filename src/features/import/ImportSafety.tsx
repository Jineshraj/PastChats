import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { bytes } from "@/core/archive";
import type { MergePlan, UnlinkedFile } from "@/core/merge";
import { displayDate, type Preview } from "@/core/parsers/whatsapp";

function Comparison({label,names,start,end}:{
  label:string; names:string[]; start:number|null; end:number|null;
}) {
  return <p><strong>{label}</strong> · {start!==null && end!==null ? displayDate.formatRange(start,end) : "Unknown dates"}
    <br/><bdi>{names.slice(0,3).join(", ") || "No named senders"}</bdi>{names.length>3 && "…"}</p>;
}

export function MergeWarning({review,preview,confirmed,change,disabled}:{
  review:NonNullable<MergePlan["review"]>; preview:Preview; confirmed:boolean;
  change:(value:boolean)=>void; disabled:boolean;
}) {
  return <div className="import-review grid gap-2" id="merge-review">
    <strong className="flex items-center gap-2"><TriangleAlert/>Check that these chats belong together</strong>
    <p role="alert">{review.reasons.join(" ")}</p>
    <Comparison label={"Saved · "+review.savedName} {...review}/>
    <Comparison label={"Incoming · "+review.sourceFile} names={preview.participants} start={preview.start} end={preview.end}/>
    <p>Senders · {review.shared} shared · {review.onlySaved} saved only · {review.onlyIncoming} incoming only</p>
    <label className="check"><input type="checkbox" checked={confirmed} disabled={disabled}
      onChange={e=>change(e.target.checked)}/>I’ve checked both chats and want to merge them.</label>
  </div>;
}

export function FileReview({files,value,change,disabled}:{
  files:UnlinkedFile[]; value?:"keep"|"exclude"; change:(value:"keep"|"exclude")=>void; disabled:boolean;
}) {
  const [limit,setLimit]=useState(25);
  return <fieldset id="file-review" className="import-review" disabled={disabled}>
    <legend>{files.length.toLocaleString()} unlinked {files.length===1?"file":"files"} · {bytes(files.reduce((n,f)=>n+f.size,0))}</legend>
    <p>These files have no matching message. They may be private or unrelated. Files you keep will be stored in this chat and its backups.</p>
    <details><summary>Review filenames</summary>
      <ul className="max-h-32 overflow-auto">
        {files.slice(0,limit).map((f,i)=><li key={i}><bdi>{f.name}</bdi> · {bytes(f.size)}</li>)}
      </ul>
      {files.length>limit && <button className="btn" type="button" onClick={()=>setLimit(limit+50)}>Show more</button>}
    </details>
    <label className="check"><input type="radio" name="unlinked" value="exclude" checked={value==="exclude"}
      onChange={()=>change("exclude")}/>Exclude unlinked files</label>
    <label className="check"><input type="radio" name="unlinked" value="keep" checked={value==="keep"}
      onChange={()=>change("keep")}/>Keep unlinked files</label>
  </fieldset>;
}
