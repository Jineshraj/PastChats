import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpToLine, LockKeyhole, MessagesSquare, TriangleAlert } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { changePerspective, loadMessages, setBookmark } from "@/db/library";
import { Bookmark, CalendarDays, Square, SquareCheck } from "lucide-react";
import { Highlight } from "../search/Highlight";
import type { Target } from "../search/Finder";
import type { Selected } from "@/core/selection";
import { Selection } from "./Selection";
import type { Conversation } from "@/core/library";
import type { ImportSummary, SavedMessage } from "@/core/import";
import { displayDate } from "@/core/parsers/whatsapp";
import { FileText, Image as ImageIcon, Link2, Mic } from "lucide-react";
import type { Group } from "@/core/archive";
import { Health } from "./Health";
import { Attachment } from "./Attachment";
import { Gallery } from "./Gallery";

const tabs = { Chat: MessagesSquare, Media: ImageIcon, Audio: Mic, Documents: FileText, Links: Link2 };

const PAGE = 128;
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit" });

type Tools = { target?:Target; marks?:Set<number>; jump:()=>void };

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

function MessageRow({ row, perspective, color, marked, selected, select, bookmark, query }: {
  row:SavedMessage; perspective?:string; color:number; marked:boolean; selected:boolean;
  select:()=>void; bookmark:()=>void; query?:string;
}) {
  const mine = row.sender && row.sender === perspective;
  const text = row.attachments && !query ? row.text.replace(/[\u200e\u200f]?<attached:[^<>]+>/gi,"").replace(/^.*\(file attached\)\s*$/gim,"").trim() : row.text;
  return <>
    {row.startsDay && row.timestamp !== null && <div className="day-label"><span>{displayDate.format(row.timestamp)}</span></div>}
    <article className={row.type + (mine ? " mine" : "")} title={row.originalTimestamp || "Unrecognized entry"}>
      <div className="message-info">
        {row.type === "unknown" ? <><TriangleAlert/>Unrecognized · line {row.line}</> :
          <><bdi className={"sender sender-" + color}>{row.sender || "System"}</bdi>
          <time>{clock.format(row.timestamp!)}</time></>}
        <div className="message-actions">
          <button title={marked?"Remove bookmark":"Bookmark message"} aria-pressed={marked} onClick={bookmark}>
            <Bookmark fill={marked?"currentColor":"none"}/>
          </button>
          <button title={selected?"Deselect message":"Select message"} aria-pressed={selected} onClick={select}>
            {selected?<SquareCheck/>:<Square/>}
          </button>
        </div>
      </div>
      {row.attachments?.map((a,i) => <Attachment key={i} asset={a} id={row.conversationId}/>)}
      <div className="message-text" dir="auto">{query?<Highlight text={text} query={query}/>:text}</div>
    </article>
  </>;
}

export default function Timeline({ conversation, summary, ...tools }: { conversation: Conversation; summary: ImportSummary } & Tools) {
  const [tab,setTab] = useState<Group | "Chat">("Chat");
  useEffect(()=>{ if (tools.target) setTab("Chat"); },[tools.target]);
  return <section className="chat-view" aria-label="Read-only chat">
    <div className="viewer-nav">
      <nav aria-label="Conversation sections">
        {(Object.keys(tabs) as (Group | "Chat")[]).map(name => {
          const Icon = tabs[name];
          return <button key={name} aria-pressed={tab === name} onClick={()=>setTab(name)}><Icon/>{name}</button>;
        })}
      </nav>
      <Health summary={summary} imports={conversation.imports}/>
    </div>
    {tab === "Chat" ? <Messages conversation={conversation} summary={summary} {...tools}/> :
      summary.report ? <Gallery key={tab} id={conversation.id} group={tab} count={summary.report.groups[tab]}/> :
      <p className="p-5">This older import has no gallery index. Import the original file again to build one.</p>}
  </section>;
}

function Messages({ conversation, summary, marks, target, jump }: { conversation:Conversation; summary:ImportSummary } & Tools) {
  const { id, perspective } = conversation;
  const scroll = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<SavedMessage[]>([]);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [selected,setSelected] = useState(new Map<number,Selected>());
  function toggle({sequence,text,sender,originalTimestamp}:SavedMessage) {
    setSelected(before=>{
      const next = new Map(before);
      if (!next.delete(sequence)) next.set(sequence,{sequence,text,sender,originalTimestamp});
      return next;
    });
  }
  const virtual = useVirtualizer({
    count: summary.count, getScrollElement: () => scroll.current,
    estimateSize: () => 82, overscan: 7,
  });
  const visible = virtual.getVirtualItems();
  const first = Math.floor((visible[0]?.index ?? 0) / PAGE) * PAGE;
  const end = Math.min(summary.count, (1 + Math.floor((visible.at(-1)?.index ?? 0) / PAGE)) * PAGE);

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
      const hit = scroll.current?.querySelector<HTMLElement>(".is-target mark");
      if (hit && scroll.current && hit.closest("article")!.offsetHeight>scroll.current.clientHeight)
        hit.scrollIntoView({block:"center"});
    });
    return ()=>cancelAnimationFrame(frame);
  },[target,loaded,virtual]);

  useEffect(() => {
    let ignore = false;
    loadMessages(id, first, end).then(result => {
      if (ignore) return;
      if (result.length !== end - first) throw Error("Incomplete range");
      setRows(result);
    }).catch(() => {
      if (!ignore) setError("Could not read this part of the conversation.");
    });
    return () => { ignore = true; };
  }, [id, first, end, retry]);

  return <>
    <div className="chat-tools flex flex-wrap items-center gap-3">
      <span>{summary.count.toLocaleString()} {summary.count===1?"message":"messages"}</span>
      <button title="Jump to date" onClick={jump}><CalendarDays/><span>Jump to date</span></button>
      <label className="flex items-center gap-2 ml-auto">My Perspective
        <select value={perspective ?? ""} onChange={e => {
          changePerspective(id,e.target.value).catch(() => setError("Could not save your perspective."));
        }}>
          <option value="">Neutral</option>
          {summary.participants.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
    </div>
    {selected.size>0 && <Selection selected={selected} clear={()=>setSelected(new Map())}/>}
    {summary.warnings.length > 0 && <details className="chat-warnings">
      <summary>Import notes · {summary.unknown} unrecognized</summary>
      {summary.warnings.map(w => <p key={w}>{w}</p>)}
    </details>}
    {error && <div role="alert">{error} <button className="btn" onClick={() => { setError(""); setRetry(n=>n+1); }}>Retry</button></div>}
    <div ref={scroll} className="chat-scroll" tabIndex={0} aria-label="Conversation messages">
      <div className="timeline" style={{ height: virtual.getTotalSize() }}>
        {visible.map(v => {
          const row = rows[v.index - (rows[0]?.sequence ?? 0)];
          return <div key={v.key} ref={row ? virtual.measureElement : undefined}
            data-index={v.index} className={"message-row"+(target?.sequence===v.index?" is-target":"")+(selected.has(v.index)?" is-selected":"")}
            style={{ transform: "translateY(" + v.start + "px)" }}>
            {row ? <MessageRow row={row} perspective={perspective}
              marked={!!marks?.has(row.sequence)} selected={selected.has(row.sequence)}
              query={matches(target,row.sequence) ? target?.query : undefined} select={()=>toggle(row)}
              bookmark={()=>setBookmark(id,row.sequence,!marks?.has(row.sequence)).catch(()=>setError("Could not update bookmark."))}
              color={summary.participants.indexOf(row.sender || "") % 7}/> : <span>Loading…</span>}
          </div>;
        })}
      </div>
    </div>
    <div className="chat-status flex items-center gap-2">
      <LockKeyhole/>Read-only · WhatsApp
      <button className="ml-auto" title="First message" onClick={() => virtual.scrollToIndex(0)}><ArrowUpToLine/>First</button>
      <button title="Last message" onClick={() => virtual.scrollToIndex(summary.count-1, { align:"end" })}><ArrowDownToLine/>Last</button>
    </div>
  </>;
}
