import { localDay } from "@/core/time";
import { messageStamp } from "@/core/selection";
import { basename, whatsappCaption } from "@/core/archive";
import type { Platform } from "@/core/platforms";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bookmark, CalendarDays, ChevronLeft, ChevronRight, ListFilter, Search, X } from "lucide-react";
import { subtree, type Conversation, type Item } from "@/core/library";
import type { LibraryInfo } from "@/core/libraryInfo";
import type { SavedMessage } from "@/core/import";
import { day, emptyFilters, fold, kinds, type Filters, type Hits, type SearchRequest } from "@/core/search";
import { resultMessages, setBookmark } from "@/db/library";
import { Highlight, LinkMatch } from "./Highlight";
import { useSearch, type SearchWorker } from "./useSearch";

export type FinderMode = "search" | "bookmarks" | "jump";
export type Target = { id:string; sequence:number; query:string; matches:Uint32Array; links?:Map<number,number> };
export type Marks = Map<string,Set<number>>;
type Props = {
  info:LibraryInfo;
  items:Item[]; initialScope:string; mode:FinderMode; marks:Marks;
  worker:SearchWorker; close:()=>void; visit:(target:Target)=>void;
};
const size = 24;
function hitAt(hits:Hits[], index:number):[string,number] {
  for (const hit of hits) {
    if (index < hit.sequences.length) return [hit.id,hit.sequences[index]];
    index -= hit.sequences.length;
  }
  throw Error("Missing result");
}

function attachmentLabel(row:SavedMessage) {
  const files=row.attachments;
  if (!files?.length) return "";
  const first=files[0];
  const kind={image:"Photo",video:"Video",sticker:"Sticker",audio:"Audio",document:"Document",link:"Link",media:"Media"};
  const label=first.kind==="document" ? "Document — "+basename(first.name) :
    first.kind==="audio" && /voice_messages\/|^PTT-|\/PTT-|\bvoice[_ -]?message/i.test(first.name) ? "Voice message" : kind[first.kind];
  return label+(files.length>1?" +"+(files.length-1):"");
}

function Results({ hits, offset, total, query, choose, marks, names, platforms }: {
  hits:Hits[]; offset:number; total:number; query:string; choose:(n:number)=>void;
  marks:Marks; platforms:Map<string,Platform>; names:Map<string,string>;
}) {
  const [rows,setRows] = useState<SavedMessage[]>([]);
  const [error,setError] = useState("");
  useEffect(() => {
    let ignore = false;
    setRows([]);
    const keys = Array.from({length:Math.min(size,total-offset)},(_,i)=>hitAt(hits,i+offset));
    resultMessages(keys).then(messages => {
      if (ignore) return;
      if (messages.some(m=>!m)) throw Error();
      setRows(messages as SavedMessage[]);
    }).catch(()=>{ if (!ignore) setError("Could not read these messages. Reopen search to retry."); });
    return () => { ignore = true; };
  },[hits,offset,total]);
  return <div className="find-list">
    {error && <p role="alert">{error}</p>}
    {rows.map((row,i) => {
      const id = row.conversationId;
      const platform=platforms.get(id)!;
      const link=hits.find(h=>h.id===id)?.links?.get(row.sequence);
      const hasTextHit=!!query && fold(row.text).includes(fold(query));
      const body=platform==="whatsapp" && row.attachments && !hasTextHit ? whatsappCaption(row.text) : row.text;
      const marked = !!marks.get(id)?.has(row.sequence);
      return <div className="find-result" key={id+":"+row.sequence}>
        <button onClick={()=>choose(offset+i)}>
          <small>
            <span className="result-origin"><bdi>{names.get(id)}</bdi> · <bdi className="truncate" title={row.sender ?? undefined}>{row.sender ?? (row.type==="system" ? "System" : "Unrecognized")}</bdi></span>
            {messageStamp({...row,platform}) || "Unknown time"}
          </small>
          <bdi className="message-text">{body.trim() ? <Highlight text={body} spans={row.telegram?.spans} query={query} snippet/> : attachmentLabel(row) || "Empty message"}</bdi>
          {link!==undefined && !hasTextHit && <LinkMatch key={link} id={id} index={link} query={query}/>}
        </button>
        <button title={marked ? "Remove bookmark" : "Bookmark message"} aria-pressed={marked}
          onClick={()=>setBookmark(id,row.sequence,!marked).catch(()=>setError("Could not change this bookmark."))}>
          <Bookmark fill={marked ? "currentColor" : "none"}/>
        </button>
      </div>;
    })}
  </div>;
}

export function Finder({items,info,initialScope,mode,marks,worker,close,visit}:Props) {
  const [scope,setScope] = useState(initialScope);
  const [saved,setSaved] = useState(mode==="bookmarks");
  const [expanded,setExpanded] = useState(false);
  const [filters,setFilters] = useState(emptyFilters);
  const [position,setPosition] = useState(0);
  const [open,setOpen] = useState(true);
  const [jumpDate,setJumpDate] = useState(()=>{
    const chat = items.find(i=>i.id===initialScope);
    return chat?.kind==="conversation" && chat.summary?.start!=null ? (chat.platform==="instagram"?localDay:day)(chat.summary.start) : "";
  });
  const selected = useRef<[string,number] | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const jump = mode==="jump";
  const { query, kind, sender, from, to } = filters;
  const { conversations, participants, names } = useMemo(()=>{
    const ids = subtree(items,scope);
    const names = new Map(items.map(item=>[item.id,info.path(item)]));
    const conversations = items.filter((i):i is Conversation => i.kind==="conversation" && !!i.summary && ids.has(i.id));
    const participants = [...new Set(conversations.flatMap(c=>c.summary!.participants))].sort((a,b)=>a.localeCompare(b));
    return { conversations,participants,names };
  },[scope,items,info]);
  const summary = conversations[0]?.summary;
  const calendarDay=conversations[0]?.platform==="instagram"?localDay:day;
  const platforms=useMemo(()=>new Map(conversations.map(c=>[c.id,c.platform])),[conversations]);
  const invalid = !!(from && to && from>to);
  const active = !invalid && (query || kind || sender || from || to || saved);
  const key = active ? JSON.stringify({
    filters, jump,
    chats:conversations.map(c=>({id:c.id,count:c.summary!.count,local:c.platform==="instagram",
      telegramLinks:c.platform==="telegram" && !!c.summary?.report?.groups.Links,
      saved:saved ? Array.from(marks.get(c.id) ?? []) : undefined})),
  } satisfies Omit<SearchRequest,"token">) : "";
  const state = useSearch(worker,key);
  const hits = state?.hits;
  const total = hits?.reduce((n,h)=>n+h.sequences.length,0) ?? 0;
  const current = Math.min(position,Math.max(total-1,0));
  const offset = Math.floor(current/size)*size;
  const status = invalid ? "End date must follow the start date." : !key ? "" :
    state?.error ? "Search failed. Close and reopen to retry." : !hits ? "Searching…" + (state?.progress ? " "+state.progress+"%" : "") :
    !total ? saved && !marks.size ? "No bookmarks yet. Open a message’s three-dot menu and choose Bookmark message." : "No matching messages." :
    total.toLocaleString() + (total===1 ? " message" : " messages");

  useLayoutEffect(()=>{
    const node=dialog.current;
    if (open) node?.showModal();
    return ()=>node?.close();
  },[open]);
  function collapse() {
    setExpanded(false);
    dialog.current?.scrollTo(0,0);
    dialog.current?.querySelector<HTMLButtonElement>(".find-options button")?.focus({preventScroll:true});
  }
  function change(next:Partial<Filters>) {
    setPosition(0);
    setFilters({...filters,...next});
  }
  function choose(n:number) {
    if (!total || !hits) return;
    const [id,sequence] = hitAt(hits,n);
    setPosition(n);
    setOpen(false);
    selected.current = [id,sequence];
    const hit=hits.find(h=>h.id===id)!;
    visit({id,sequence,query,matches:hit.sequences,links:hit.links});
  }
  // A bookmark can be removed from the timeline while browsing saved hits.
  // Return to the updated list instead of showing a stale position.
  useEffect(()=>{
    if (!saved || open || !selected.current) return;
    const [id,n] = selected.current;
    if (!marks.get(id)?.has(n)) setOpen(true);
  },[marks,saved,open]);
  useEffect(()=>{
    if (jump && open && hits?.length) choose(0);
  },[jump,hits,open]);

  if (!open) return <div className="find-strip">
    <button className="min-w-0" onClick={()=>{ if (jump) setFilters(emptyFilters); setOpen(true); }}>
      {jump ? <CalendarDays/> : saved ? <Bookmark/> : <Search/>}
      <span className="truncate">{jump ? "From "+from : query || (saved ? "Bookmarks" : "Filtered messages")}</span>
    </button>
    {!jump && <>
      <span className="ml-auto">{total ? (current+1).toLocaleString()+" / "+total.toLocaleString() : status}</span>
      <button title="Previous match" disabled={!total} onClick={()=>choose((current+total-1)%total)}><ArrowUp/></button>
      <button title="Next match" disabled={!total} onClick={()=>choose((current+1)%total)}><ArrowDown/></button>
    </>}
    <button className={jump?"ml-auto":""} title="Close results" onClick={close}><X/></button>
  </div>;

  const labels={sender,kind:kind?kinds[kind]:"",from:from && "From "+from,to:to && "To "+to};
  const applied=(Object.keys(labels) as (keyof typeof labels)[]).filter(k=>labels[k]);
  return <dialog ref={dialog} aria-label={jump?"Jump to date":"Find messages"} className={jump?"jump-dialog":"finder"} onCancel={close}>
    <div className="find-head">
      <div className="flex items-center justify-between">
        <h2>{jump ? "Jump to date" : saved ? "Bookmarks" : "Search messages"}</h2>
        <button title="Close" onClick={close}><X/></button>
      </div>
      {jump ? <>
        <p>Go to the first message on or after this date.</p>
        <label>Date<input type="date" value={jumpDate} min={summary?.start!=null?calendarDay(summary.start):undefined}
          max={summary?.end!=null?calendarDay(summary.end):undefined} onChange={e=>{setJumpDate(e.target.value); setFilters(emptyFilters);}}/></label>
        <button className="btn primary" disabled={!jumpDate || summary?.start==null || summary.end==null ||
          jumpDate<calendarDay(summary.start) || jumpDate>calendarDay(summary.end)}
          onClick={()=>change({from:jumpDate})}>Jump to date</button>
        <span role="status">{status}</span>
      </> : <>
        <div className="find-query">
          <Search/>
          <input autoFocus type="search" placeholder="Search messages" aria-label="Search messages" autoComplete="off"
            spellCheck={false} autoCapitalize="off" maxLength={500} dir="auto" value={query}
            onKeyDown={e=>{if(e.key==="Enter" && !e.nativeEvent.isComposing) choose(current);}}
            onChange={e=>change({query:e.target.value})}/>
        </div>
        <div className="find-options">
          <select aria-label="Search scope" value={scope} onChange={e=>{setScope(e.target.value); change({sender:""});}}>
            <option value="root">All archives</option>
            {items.filter(i=>i.kind!=="conversation" || i.summary).map(i=><option key={i.id} value={i.id}>{names.get(i.id)}</option>)}
          </select>
          <button className="btn" aria-expanded={expanded} onClick={()=>expanded?collapse():setExpanded(true)}><ListFilter/>{expanded?"Done":"Filters"}</button>
          <button className="btn" aria-pressed={saved} title="Bookmarks only" onClick={()=>{setSaved(!saved);setPosition(0);}}><Bookmark fill={saved?"currentColor":"none"}/></button>
        </div>
        {!expanded && applied.length>0 && <div className="find-chips" aria-label="Applied filters" role="group">
          {applied.map(k=><button key={k} aria-label={"Remove "+k+" filter, "+labels[k]} onClick={()=>{change({[k]:""});collapse();}}>
            <bdi className="truncate">{labels[k]}</bdi><X/>
          </button>)}
        </div>}
        {expanded && <div className="find-filters">
          <label>Sender<select value={sender} onChange={e=>change({sender:e.target.value})}>
            <option value="">All senders</option>
            {participants.map(p=><option key={p}>{p}</option>)}
          </select></label>
          <label>Message type<select value={kind} onChange={e=>change({kind:e.target.value as Filters["kind"]})}>
            <option value="">All types</option>
            {Object.entries(kinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>From<input type="date" value={from} onChange={e=>change({from:e.target.value})}/></label>
          <label>To<input type="date" value={to} onChange={e=>change({to:e.target.value})}/></label>
          <button className="accent" onClick={()=>change({...emptyFilters,query})}>Clear filters</button>
          <button className="btn" onClick={collapse}>Show results</button>
        </div>}
        <div className="find-pages">
          <span role="status">{status || "Enter text or choose a filter. PastChats searches this browser’s library locally."}</span>
          {total>size && <>
            <button title="Previous page" disabled={!offset} onClick={()=>setPosition(offset-size)}><ChevronLeft/></button>
            <span>{offset/size+1} / {Math.ceil(total/size)}</span>
            <button title="Next page" disabled={offset+size>=total} onClick={()=>setPosition(offset+size)}><ChevronRight/></button>
          </>}
        </div>
      </>}
    </div>
    {!jump && hits && total>0 && <Results platforms={platforms} key={offset} hits={hits} total={total} offset={offset} marks={marks}
      query={query} names={names} choose={choose}/>}
  </dialog>;
}
