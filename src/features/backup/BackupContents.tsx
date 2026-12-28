import { useMemo, useState } from "react";
import type { Summary, BackupItem } from "@/core/backup";
import { platforms } from "@/core/platforms";

export function BackupContents({summary,file}:{summary:Summary; file:string}) {
  const [limit,setLimit]=useState(25);
  const {contents,scope}=summary;
  const byId=useMemo(()=>new Map(contents.map(item=>[item.id,item])),[contents]);
  const item=byId.get(scope);
  const kind=scope==="root" ? "Full library" : item?.kind==="conversation" ? "Conversation" :
    item ? "Folder" : "Platform";
  const apps=[...new Set(contents.map(entry=>platforms[entry.platform]))];
  const conflicts=contents.filter(entry=>entry.name!==entry.restoredName).length;
  function path(entry:BackupItem) {
    const names=[entry.name];
    let parent=byId.get(entry.parentId);
    while (parent) {
      names.push(parent.name);
      parent=byId.get(parent.parentId);
    }
    return names.reverse().join(" / ");
  }
  return <>
    <p><bdi>{file}</bdi><br/><strong>{kind}</strong> · {apps.join(", ")}
      {item && <> · <bdi>{item.name}</bdi></>}</p>
    {!summary.messages && <p role="alert">No archived messages. This backup contains only folders or empty conversations.</p>}
    <details className="backup-contents">
      <summary>What’s included{conflicts>0 && " · "+conflicts+" name "+(conflicts===1?"conflict":"conflicts")}</summary>
      <ul>{contents.slice(0,limit).map(entry=><li key={entry.id}>
        {platforms[entry.platform]} · {entry.kind==="conversation"?"Chat":"Folder"} · <bdi>{path(entry)}</bdi>
        {entry.name!==entry.restoredName && <strong> → <bdi>{entry.restoredName}</bdi></strong>}
      </li>)}</ul>
      {contents.length>limit && <button className="btn" onClick={()=>setLimit(limit+25)}>Show more</button>}
    </details>
  </>;
}
