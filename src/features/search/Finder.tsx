import { localDay } from "@/core/time";
import { messageStamp } from "@/core/selection";
import { basename, whatsappCaption } from "@/core/archive";
import type { Platform } from "@/core/platforms";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Folder, MessageSquare, ArrowDown, ArrowUp, Bookmark, CalendarDays, ChevronLeft, ChevronRight, ListFilter, Search, X } from "lucide-react";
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
  registerResults:(reopen:()=>void)=>()=>void; openEntry:(id:string)=>void;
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

function Results({ selected, hits, offset, total, query, choose, marks, names, platforms }: {
  selected:[string,number] | null; hits:Hits[]; offset:number; total:number; query:string; choose:(n:number)=>void;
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
  return <>
    {error && <p role="alert">{error}</p>}
    {rows.map((row,i) => {
      const id = row.conversationId;
      const platform=platforms.get(id)!;
      const link=hits.find(h=>h.id===id)?.links?.get(row.sequence);
      const hasTextHit=!!query && fold(row.text).includes(fold(query));
      const body=platform==="whatsapp" && row.attachments && !hasTextHit ? whatsappCaption(row.text) : row.text;
      const marked = !!marks.get(id)?.has(row.sequence);
      return <div className="find-result" key={id+":"+row.sequence}>
        <button aria-current={(selected?.[0]===id && selected[1]===row.sequence) || undefined} onClick={()=>choose(offset+i)}>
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
  </>;
}

export function Finder({registerResults,openEntry,items,info,initialScope,mode,marks,worker,close,visit}:Props) {
  const [scope,setScope] = useState(initialScope);
  const [saved,setSaved] = useState(mode==="bookmarks");
  const [expanded,setExpanded] = useState(false);
  const [filters,setFilters] = useState(emptyFilters);
  const [position,setPosition] = useState(0);
  const [chosenName,setChosenName]=useState("");
  const [limit,setLimit]=useState(5);
  const scroll=useRef({dialog:0,list:0});
  const [open,setOpen] = useState(true);
  const [jumpDate,setJumpDate] = useState(()=>{
    const chat = items.find(i=>i.id===initialScope);
    return chat?.kind==="conversation" && chat.summary?.start!=null ? (chat.platform==="instagram"?localDay:day)(chat.summary.start) : "";
  });
  const [selected,setSelected]=useState<[string,number] | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const jump = mode==="jump";
  const { query, kind, sender, from, to } = filters;
  const { conversations, participants, names, entries } = useMemo(()=>{
    const ids = subtree(items,scope);
    const names = new Map(items.map(item=>[item.id,info.path(item)]));
    const conversations = items.filter((i):i is Conversation => i.kind==="conversation" && !!i.summary && ids.has(i.id));
    const participants = [...new Set(conversations.flatMap(c=>c.summary!.participants))].sort((a,b)=>a.localeCompare(b));
    const entries=items.filter(item=>ids.has(item.id) && item.id!==scope && item.kind!=="platform");
    return { conversations,participants,names,entries };
  },[scope,items,info]);
  const summary = conversations[0]?.summary;
  const calendarDay=conversations[0]?.platform==="instagram"?localDay:day;
  const platforms=useMemo(()=>new Map(conversations.map(c=>[c.id,c.platform])),[conversations]);
  const firstDay=summary?.start!=null ? calendarDay(summary.start) : "";
  const lastDay=summary?.end!=null ? calendarDay(summary.end) : "";
  const outOfRange=!!jumpDate && (jumpDate<firstDay || jumpDate>lastDay);
  const needle=!saved && !jump && !sender ? fold(query.trim()) : "";
  const matchingNames=useMemo(()=>needle && !kind && !from && !to ?
    entries.filter(item=>fold(item.name).includes(needle)) : [],[entries,needle,kind,from,to]);
  const participant=needle && participants.find(p=>fold(p)===needle);
  const invalid = !!(from && to && from>to);
  const active = !invalid && (query || kind || sender || from || to || saved);
  const key = useMemo(()=>active ? JSON.stringify({
    filters, jump,
    chats:conversations.map(c=>({id:c.id,count:c.summary!.count,local:c.platform==="instagram",
      telegramLinks:c.platform==="telegram" && !!c.summary?.report?.groups.Links,
      saved:saved ? Array.from(marks.get(c.id) ?? []) : undefined})),
  } satisfies Omit<SearchRequest,"token">) : "",[active,filters,jump,conversations,saved,marks]);
  const options=useMemo(()=>items.filter(i=>i.kind!=="conversation" || i.summary)
    .map(i=><option key={i.id} value={i.id}>{names.get(i.id)}</option>),[items,names]);
  const state = useSearch(worker,key);
  const hits = state?.hits;
  const total = hits?.reduce((n,h)=>n+h.sequences.length,0) ?? 0;
  const current = Math.min(position,Math.max(total-1,0));
  const offset = Math.floor(current/size)*size;
  const status = invalid ? "End date must follow the start date." : !key ? "" :
    state?.error ? "Search failed. Close and reopen to retry." : !hits ? "Searching…" + (state?.progress ? " "+state.progress+"%" : "") :
    !total ? saved && !marks.size ? "No bookmarks yet. Open a message’s three-dot menu and choose Bookmark message." : matchingNames.length ? "No message text matched." : "No matching messages." :
    total.toLocaleString() + (total===1 ? " message" : " messages");

  function rememberScroll() {
    const node=dialog.current!;
    scroll.current={dialog:node.scrollTop,list:node.querySelector(".find-list")?.scrollTop ?? 0};
  }
  function reopen() {
    if (jump) setFilters(emptyFilters);
    setOpen(true);
  }
  useLayoutEffect(()=>{
    const node=dialog.current!;
    if (!open) return registerResults(reopen);
    node.showModal();
    const current=node.querySelector<HTMLButtonElement>('[aria-current="true"]');
    if (current) {
      current.focus({preventScroll:true});
      node.scrollTop=scroll.current.dialog;
      const list=node.querySelector(".find-list");
      if (list) list.scrollTop=scroll.current.list;
      current.scrollIntoView({block:"nearest"});
    }
    return ()=>node.close();
  },[open,registerResults]);
  function collapse() {
    setExpanded(false);
    dialog.current?.scrollTo(0,0);
    dialog.current?.querySelector<HTMLButtonElement>(".find-options button")?.focus({preventScroll:true});
  }
  function change(next:Partial<Filters>) {
    setSelected(null);
    setChosenName("");
    setLimit(5);
    setPosition(0);
    setFilters({...filters,...next});
  }
  function choose(n:number) {
    if (!total || !hits) return;
    const [id,sequence] = hitAt(hits,n);
    if (open) rememberScroll();
    setChosenName("");
    setPosition(n);
    setOpen(false);
    setSelected([id,sequence]);
    const hit=hits.find(h=>h.id===id)!;
    visit({id,sequence,query,matches:hit.sequences,links:hit.links});
  }
  // A bookmark can be removed from the timeline while browsing saved hits.
  // Return to the updated list instead of showing a stale position.
  useEffect(()=>{
    if (!saved || open || !selected) return;
    const [id,n] = selected;
    if (!marks.get(id)?.has(n)) setOpen(true);
  },[marks,saved,open,selected]);
  useEffect(()=>{
    if (jump && open && hits?.length) choose(0);
  },[jump,hits,open]);

  const strip=!open && <div className="find-strip">
    <button className="min-w-0" title="Return to results" onClick={reopen}>
      {jump ? <CalendarDays/> : saved ? <Bookmark/> : <Search/>}
      <span className="truncate">{jump ? "From "+from : query || (saved ? "Bookmarks" : "Filtered messages")}</span>
    </button>
    {!jump && !chosenName && <>
      <span className="ml-auto">{total ? (current+1).toLocaleString()+" / "+total.toLocaleString() : status}</span>
      <button title="Previous match" disabled={!total} onClick={()=>choose((current+total-1)%total)}><ArrowUp/></button>
      <button title="Next match" disabled={!total} onClick={()=>choose((current+1)%total)}><ArrowDown/></button>
    </>}
    <button className={jump || chosenName?"ml-auto":""} title="Close results" onClick={close}><X/></button>
  </div>;

  const labels={sender,kind:kind?kinds[kind]:"",from:from && "From "+from,to:to && "To "+to};
  const applied=(Object.keys(labels) as (keyof typeof labels)[]).filter(k=>labels[k]);
  return <>{strip}<dialog ref={dialog} aria-label={jump?"Jump to date":"Find messages"} className={jump?"jump-dialog":"finder"} onCancel={close}>
    <div className="find-head">
      <div className="flex items-center justify-between">
        <h2>{jump ? "Jump to date" : saved ? "Bookmarks" : "Search messages"}</h2>
        <button title="Close" onClick={close}><X/></button>
      </div>
      {jump ? <>
        <p>{firstDay && lastDay ? "First message on or after a date from "+firstDay+" to "+lastDay+"." : "No dated messages available."}</p>
        <label>Date<input type="date" value={jumpDate} min={firstDay} max={lastDay} aria-invalid={outOfRange} onChange={e=>{setJumpDate(e.target.value); setFilters(emptyFilters);}}/></label>
        <button className="btn primary" disabled={!jumpDate || !firstDay || !lastDay || outOfRange}
          onClick={()=>change({from:jumpDate})}>Jump to date</button>
        <span role="status">{outOfRange?"Choose a date within the chat’s date range.":!jumpDate?"Enter a valid date.":status}</span>
      </> : <>
        <div className="find-query">
          <Search/>
          <input autoFocus type="search" placeholder={entries.length?"Messages, chats and folders":"Search messages"} aria-label="Search messages" autoComplete="off"
            spellCheck={false} autoCapitalize="off" maxLength={500} dir="auto" value={query}
            onKeyDown={e=>{if(e.key==="Enter" && !e.nativeEvent.isComposing) choose(current);}}
            onChange={e=>change({query:e.target.value})}/>
        </div>
        <div className="find-options">
          <select aria-label="Search scope" value={scope} onChange={e=>{setScope(e.target.value); change({sender:""});}}>
            <option value="root">All archives</option>
            {open && options}
          </select>
          <button className="btn" aria-expanded={expanded} onClick={()=>expanded?collapse():setExpanded(true)}><ListFilter/>{expanded?"Done":"Filters"}</button>
          <button className="btn" aria-pressed={saved} title="Bookmarks only" onClick={()=>{setSaved(!saved);change({});}}><Bookmark fill={saved?"currentColor":"none"}/></button>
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
    {!jump && <div className="find-list" key={offset}>
      {participant && <button className="sender-match" onClick={()=>{change({sender:participant,query:""});collapse();}}>
        Messages from <bdi>{participant}</bdi>
      </button>}
      {matchingNames.length>0 && <section className="name-results" aria-label="Matching names">
        <div className="label">Chats and folders · {matchingNames.length}</div>
        {matchingNames.slice(0,limit).map(item=><button key={item.id} aria-current={chosenName===item.id || undefined}
          onClick={()=>{
            rememberScroll();
            setSelected(null);
            setChosenName(item.id);
            setOpen(false);
            openEntry(item.id);
          }}>
          {item.kind==="conversation"?<MessageSquare/>:<Folder/>}<bdi>{names.get(item.id)}</bdi>
        </button>)}
        {matchingNames.length>limit && <button className="accent" onClick={()=>setLimit(limit+25)}>Show more matches</button>}
      </section>}
      {hits && total>0 && <Results selected={selected} platforms={platforms} hits={hits} total={total} offset={offset} marks={marks}
      query={query} names={names} choose={choose}/>}
    </div>}
  </dialog></>;
}
