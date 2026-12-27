import { useState } from "react";
import { platforms, type Platform } from "@/core/platforms";
import type { ChatChoice } from "@/core/import";

const pageSize=50;

export function ChatPicker({platform,chats,selected,change,disabled,single=false}:{
  platform:Platform; chats:ChatChoice[]; selected:Set<number>; change:(value:Set<number>)=>void; disabled:boolean; single?:boolean;
}) {
  const [page,setPage]=useState(0);
  const [query,setQuery]=useState("");
  const needle=query.trim().normalize().toLowerCase();
  const matches=chats.map((chat,index)=>({...chat,index})).filter(c=>c.name.normalize().toLowerCase().includes(needle));
  const visible=matches.slice(page*pageSize,(page+1)*pageSize);
  return <fieldset className="chat-picker" disabled={disabled}>
    <legend>{single?"Choose one "+platforms[platform]+" chat":"Choose "+platforms[platform]+" chats · "+selected.size+" selected"}</legend>
    <p>Only selected conversations and their referenced files will be saved.</p>
    {chats.length>8 && <input type="search" aria-label="Filter conversations" placeholder="Find a chat" spellCheck={false}
      autoComplete="off" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>}
    {!single && <div className="flex items-center justify-between">
      <button type="button" className="btn" onClick={()=>{
        const next=new Set(selected);
        for (const c of matches) if (c.count) next.add(c.index);
        change(next);
      }}>{needle?"Select matches":"Select all"}</button>
      <button type="button" className="btn" disabled={!selected.size} onClick={()=>change(new Set())}>Clear</button>
    </div>}
    <div className="pick-list" key={page+":"+needle}>
      {!visible.length && <p>No matching chats</p>}
      {visible.map(c=><label key={c.index}>
        <input type={single?"radio":"checkbox"} name={single?"source-chat":undefined} disabled={!c.count} checked={selected.has(c.index)} onChange={e=>{
          if (single) return change(new Set([c.index]));
          const next=new Set(selected);
          if (e.target.checked) next.add(c.index); else next.delete(c.index);
          change(next);
        }}/>
        <bdi>{c.name}</bdi>
        <small>{c.count===1?"1 message":c.count?c.count.toLocaleString()+" messages":"Empty"}</small>
      </label>)}
    </div>
    {matches.length>pageSize && <div className="flex items-center justify-between">
      <button className="btn" type="button" disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
      <span>{page+1} / {Math.ceil(matches.length/pageSize)}</span>
      <button className="btn" type="button" disabled={(page+1)*pageSize>=matches.length} onClick={()=>setPage(page+1)}>Next</button>
    </div>}
  </fieldset>;
}
