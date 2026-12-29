import { localClock, localDate, localDay } from "@/core/time";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDownToLine, ArrowUpToLine, BookOpen, Copy, Share2, MessagesSquare, TriangleAlert, X } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { loadMessages, setBookmark } from "@/db/library";
import { ReadingSettings, TextSize } from "./ReadingSettings";
import { Bookmark, CalendarDays, Square, SquareCheck } from "lucide-react";
import { Highlight, LinkMatch } from "../search/Highlight";
import { fold } from "@/core/search";
import type { Target } from "../search/Finder";
import { messageStamp, type Selected } from "@/core/selection";
import { Selection, type MessageActions } from "./Selection";
import { Actions } from "../Actions";
import { useInitialPlace, useReadingPosition } from "./useReadingPosition";
import type { Conversation } from "@/core/library";
import { messageCount } from "@/core/libraryInfo";
import type { ImportSummary, SavedMessage } from "@/core/import";
import { displayDate } from "@/core/parsers/whatsapp";
import { FileText, Image as ImageIcon, Link2, Mic } from "lucide-react";
import { whatsappCaption, type Group } from "@/core/archive";
import { Health } from "./Health";
import { Attachment } from "./Attachment";
import { Gallery, type GalleryPositions } from "./Gallery";

const tabs = { Chat: MessagesSquare, Media: ImageIcon, Audio: Mic, Documents: FileText, Links: Link2 };

const PAGE = 128;
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit" });

type Tools = { target?:Target; marks?:Set<number>; jump:()=>void };

type ReaderTools = Tools & {
  galleries:GalleryPositions; closeFinder:()=>void;
  registerBack:(leave:()=>void)=>()=>void;
};

function matches(target:Target | undefined,n:number) {
  if (!target?.query) return false;
  const values = target.matches;
  let low = 0, high = values.length;
  while (low<high) {
    const middle = (low+high)>>>1;
    if (values[middle]<n) low = middle+1;
    else high = middle;
  }
  return values[low]===n;
}

function MessageRow({ row, platform, body, perspective, color, marked, selected, select, bookmark, query, link, selecting, copy, share }: {
  platform:Conversation["platform"]; body:string;
  row:SavedMessage; perspective?:string; color:number; marked:boolean; selected:boolean;
  select:()=>void; bookmark:()=>void; query?:string; link?:number; selecting:boolean; copy:()=>void; share:()=>void;
}) {
  const mine = row.sender && row.sender === perspective;
  const canShare=!!body.trim();
  return <>
    {row.startsDay && row.timestamp !== null && <div className="day-label"><span>{(platform==="instagram"?localDate:displayDate).format(row.timestamp)}</span></div>}
    <article tabIndex={-1} className={row.type + (mine ? " mine" : "")} title={messageStamp({...row,platform}) || "Unrecognized entry"}>
      <div className="message-info">
        {row.type === "unknown" ? <><TriangleAlert/>Unrecognized · line {row.line}</> :
          <><bdi className={"sender sender-" + color}>{row.sender || "System"}</bdi>
          <time>{(platform==="instagram"?localClock:clock).format(row.timestamp!)}</time></>}
        <div className="message-actions">
          {marked && !selecting && <button title="Remove bookmark" aria-pressed="true" onClick={bookmark}><Bookmark fill="currentColor"/></button>}
          {selecting && canShare && <button title={selected?"Deselect message":"Select message"} aria-pressed={selected} onClick={select}>
            {selected?<SquareCheck/>:<Square/>}
          </button>}
          <Actions label="Message actions" detail={<div className="full-sender">
            {row.sender && <p>From <bdi>{row.sender}</bdi></p>}
            <p>{messageStamp({...row,platform}) || "Timestamp unavailable"}</p>
          </div>}>
            {canShare ? <>
              <button onClick={copy}><Copy/>Copy text</button>
              <button onClick={share}><Share2/>Share text</button>
            </> : <p className="p-3">No message text to copy or share. Only text messages and captions can be selected.</p>}
            <button onClick={bookmark}><Bookmark/>{marked?"Remove bookmark":"Bookmark message"}</button>
            {canShare && <button onClick={select}><SquareCheck/>{selected?"Deselect message":"Select message"}</button>}
          </Actions>
        </div>
      </div>
      {row.telegram?.replyTo!==undefined && <blockquote>Reply to <bdi>{row.telegram.quote || "message #"+row.telegram.replyTo}</bdi></blockquote>}
      {row.attachments?.map((a,i) => <Attachment key={i} asset={a} id={row.conversationId}/>)}
      <div className="message-text" dir="auto">{query || row.telegram?.spans?.length ? <Highlight text={query?row.text:body} query={query ?? ""} spans={row.telegram?.spans}/> : body}</div>
      {query && link!==undefined && !fold(row.text).includes(fold(query)) &&
        <LinkMatch key={link} id={row.conversationId} index={link} query={query}/>}
      {!!row.reactions?.length && <details className="reactions">
        <summary>{[...new Set(row.reactions.map(r=>r.reaction))].slice(0,5).join(" ")} · {row.reactions.length} {row.reactions.length===1?"reaction":"reactions"}</summary>
        {row.reactions.map((r,i)=><div key={i}>{r.reaction} <bdi>{r.actor}</bdi></div>)}
      </details>}
    </article>
  </>;
}

function shareable(row:SavedMessage,platform:Conversation["platform"]):Selected {
  const {sequence,sender,originalTimestamp,timestamp,text}=row;
  return {sequence,sender,originalTimestamp,timestamp,platform,text:platform==="whatsapp" && row.attachments ? whatsappCaption(text) : text};
}

export default function Timeline({ conversation, summary, ...tools }: { conversation: Conversation; summary: ImportSummary } & ReaderTools) {
  const [tab,setTab] = useState<Group | "Chat">("Chat");
  const [source,setSource]=useState<Target>();
  function showSource(sequence:number) {
    tools.closeFinder();
    setSource({id:conversation.id,sequence,query:"",matches:new Uint32Array()});
    setTab("Chat");
  }
  const [selected,setSelected] = useState(new Map<number,Selected>());
  function toggle(row:Selected) {
    setSelected(before=>{
      const next = new Map(before);
      if (!next.delete(row.sequence)) next.set(row.sequence,row);
      return next;
    });
  }
  const [focus,setFocus]=useState(false);
  useLayoutEffect(()=>{
    if (tab!=="Chat") return tools.registerBack(()=>setTab("Chat"));
    if (focus) return tools.registerBack(()=>setFocus(false));
    if (selected.size) return tools.registerBack(()=>setSelected(new Map()));
  },[tab,focus,!!selected.size,tools.registerBack]);
  useEffect(()=>{
    if (tools.target) {
      setSource(undefined);
      setTab("Chat");
    }
  },[tools.target]);
  return <section className="chat-view" aria-label="Read-only chat">
    <div className="viewer-nav">
      <nav aria-label="Conversation sections">
        {(Object.keys(tabs) as (Group | "Chat")[]).map(name => {
          const Icon = tabs[name];
          return <button key={name} aria-label={name} aria-pressed={tab === name} onClick={()=>{setSource(undefined);setTab(name);}}><Icon/><span>{name}</span></button>;
        })}
      </nav>
      <Health local={conversation.platform==="instagram"} summary={summary} imports={conversation.imports}/>
    </div>
    {tab === "Chat" ? <Messages focus={focus} setFocus={setFocus} conversation={conversation} summary={summary} selected={selected}
      toggle={toggle} clear={()=>setSelected(new Map())} {...tools} target={source ?? tools.target}/> :
      summary.report ? <Gallery positions={tools.galleries} key={tab} id={conversation.id} group={tab} count={summary.report.groups[tab]} show={showSource}/> :
      <p className="p-5">This older import has no gallery index. Import the original file again to build one.</p>}
  </section>;
}

function Messages({ conversation, summary, marks, target, jump, selected, toggle, clear, focus, setFocus }: {
  focus:boolean; setFocus:(value:boolean)=>void;
  conversation:Conversation; summary:ImportSummary; selected:Map<number,Selected>; toggle:(row:Selected)=>void; clear:()=>void;
} & Tools) {
  const { id, perspective } = conversation;
  const local=conversation.platform==="instagram";
  const scroll = useRef<HTMLDivElement>(null);
  const actions=useRef<MessageActions>(null);
  const [size,setSize]=useState(()=>{
    try {
      const n=Number(localStorage.getItem("pastchats-text-size"));
      if (Number.isInteger(n) && n>=13 && n<=24) return n;
    } catch { /* Use the default. */ }
    return 15;
  });
  const place=useInitialPlace(id,summary.count);
  function resize(n:number) {
    setSize(n);
    try { localStorage.setItem("pastchats-text-size",String(n)); } catch { /* Session only. */ }
  }
  useEffect(()=>{
    if (!focus) return;
    function exit(e:KeyboardEvent) {
      if (e.key==="Escape" && !document.querySelector("dialog[open]")) setFocus(false);
    }
    window.addEventListener("keydown",exit);
    return ()=>window.removeEventListener("keydown",exit);
  },[focus]);
  const [rows, setRows] = useState<SavedMessage[]>([]);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const virtual = useVirtualizer({
    count: summary.count, getScrollElement: () => scroll.current,
    estimateSize: () => 82, overscan: 7, initialOffset:place.index*82,
  });
  const visible = virtual.getVirtualItems();
  const first = Math.floor((visible[0]?.index ?? 0) / PAGE) * PAGE;
  const end = Math.min(summary.count, (1 + Math.floor((visible.at(-1)?.index ?? 0) / PAGE)) * PAGE);
  useReadingPosition(id,place,scroll,virtual,rows[0]?.sequence===first && rows.length===end-first,
    !!target,focus+":"+size);

  useEffect(()=>{
    if (!target || target.id!==id) return;
    virtual.scrollToIndex(target.sequence,{align:"center"});
  },[target,id,virtual]);

  // Refine the estimate once the requested page has actually been measured.
  const refined = useRef<Target | undefined>(undefined);
  const loaded = !!target && rows[target.sequence-(rows[0]?.sequence ?? 0)]?.sequence===target.sequence;
  useEffect(()=>{
    if (!target || !loaded || refined.current===target) return;
    const frame = requestAnimationFrame(()=>{
      refined.current = target;
      virtual.scrollToIndex(target.sequence,{align:"center"});
      scroll.current?.querySelector<HTMLElement>(".is-target article")?.focus({preventScroll:true});
      const hit = scroll.current?.querySelector<HTMLElement>(".is-target mark");
      if (hit && scroll.current && hit.closest("article")!.offsetHeight>scroll.current.clientHeight)
        hit.scrollIntoView({block:"center"});
    });
    return ()=>cancelAnimationFrame(frame);
  },[target,loaded,virtual]);

  useEffect(() => {
    let ignore = false;
    // Look back one row to determine the local day at a virtual page boundary.
    const start=local?Math.max(first-1,0):first;
    loadMessages(id, start, end).then(result => {
      if (ignore) return;
      if (result.length !== end - start) throw Error("Incomplete range");
      if (local) for (let i=first-start;i<result.length;i++) {
        const row=result[i], previous=result[i-1]?.timestamp;
        if (row.timestamp===null) continue;
        row.startsDay=previous==null || localDay(previous)!==localDay(row.timestamp);
      }
      setRows(result.slice(first-start));
    }).catch(() => {
      if (!ignore) setError("Could not read this part of the conversation.");
    });
    return () => { ignore = true; };
  }, [id, first, end, retry, local]);

  return <>
    <div className={"chat-tools flex items-center gap-2"+(focus?" reading":"")}>
      {focus ? <bdi className="reading-name truncate">{conversation.name}</bdi> : <>
      <span className="chat-count">{messageCount(summary.count)}</span>
      <button title="Jump to date" onClick={jump}><CalendarDays/><span>Jump to date</span></button>
      <ReadingSettings platform={conversation.platform} id={id} perspective={perspective} participants={summary.participants} size={size} resize={resize}/>
      </>}
      {focus && <TextSize size={size} resize={resize}/>}
      <button className="focus-toggle" aria-pressed={focus} title={focus?"Exit focus mode":"Focus mode"} onClick={()=>setFocus(!focus)}>
        {focus?<X/>:<BookOpen/>}<span>{focus?"Exit focus":"Focus"}</span>
      </button>
    </div>
    <Selection ref={actions} selected={selected} clear={clear}/>
    {summary.unknown > 0 && <details className="chat-warnings">
      <summary>Import notes · {summary.unknown} unrecognized</summary>
      {summary.warnings.map(w => <p key={w}>{w}</p>)}
    </details>}
    {error && <div role="alert">{error} <button className="btn" onClick={() => { setError(""); setRetry(n=>n+1); }}>Retry</button></div>}
    <div ref={scroll} className="chat-scroll" style={{"--reading-size":size+"px"} as CSSProperties} tabIndex={0} aria-label="Conversation messages">
      <div className="timeline" style={{ height: virtual.getTotalSize() }}>
        {visible.map(v => {
          const row = rows[v.index - (rows[0]?.sequence ?? 0)];
          const message=row && shareable(row,conversation.platform);
          return <div key={v.key} ref={row ? virtual.measureElement : undefined}
            data-index={v.index} className={"message-row"+(target?.sequence===v.index?" is-target":"")+(selected.has(v.index)?" is-selected":"")}
            style={{ transform: "translateY(" + v.start + "px)" }}>
            {row ? <MessageRow row={row} body={message.text} platform={conversation.platform} perspective={perspective}
              selecting={selected.size>0} copy={()=>actions.current?.copy(message)} share={()=>actions.current?.share(message)}
              marked={!!marks?.has(row.sequence)} selected={selected.has(row.sequence)}
              link={target?.links?.get(row.sequence)}
              query={matches(target,row.sequence) ? target?.query : undefined} select={()=>toggle(message)}
              bookmark={()=>setBookmark(id,row.sequence,!marks?.has(row.sequence)).catch(()=>setError("Could not update bookmark."))}
              color={summary.participants.indexOf(row.sender || "") % 7}/> : <span>Loading…</span>}
          </div>;
        })}
      </div>
    </div>
    <div className="chat-status flex items-center gap-2">
      <button title="First message" onClick={() => virtual.scrollToIndex(0)}><ArrowUpToLine/>First</button>
      <span className="mx-auto"><span className="md:hidden">{messageCount(summary.count)} · </span>Read-only</span>
      <button title="Last message" onClick={() => virtual.scrollToIndex(summary.count-1, { align:"end" })}><ArrowDownToLine/>Last</button>
    </div>
  </>;
}
