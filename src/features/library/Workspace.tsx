"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Actions } from "../Actions";
import { removeOldPositions } from "../viewer/useReadingPosition";
import { Plus, ChevronLeft, ChevronRight, Folder, FolderInput, FolderPlus, LockKeyhole, MessageSquare, MessageSquarePlus, PanelLeftOpen, Pencil, Star, Trash2 } from "lucide-react";
import { platforms, platformIds } from "@/core/platforms";
import { pathTo, type Item, type Conversation } from "@/core/library";
import { chatDates, libraryInfo } from "@/core/libraryInfo";
import { applyAction, bookmarks, library } from "@/db/library";
import { Bookmark, Search } from "lucide-react";
import { Finder, type FinderMode, type Marks, type Target } from "../search/Finder";
import { useSearchWorker } from "../search/useSearch";
import { Sidebar, type Theme } from "./Sidebar";
import { ExportHelp } from "./ExportHelp";
import { useOverlayBack } from "./useOverlayBack";
import { EntryDialog, type Dialog } from "./EntryDialog";
import { Import } from "lucide-react";
import { ImportDialog } from "../import/ImportDialog";
import Timeline from "../viewer/Timeline";
import type { GalleryPositions } from "../viewer/Gallery";
import { BackupDialog } from "../backup/BackupDialog";
import { HardDrive } from "lucide-react";

const initial = { theme: "system" as Theme, width: 264, collapsed: false };
const clamp = (width: number) => Math.min(420, Math.max(224, width));

export default function Workspace() {
  const [items, setItems] = useState<Item[]>();
  const info=useMemo(()=>libraryInfo(items ?? []),[items]);
  const [active, setActive] = useState("root");
  const [dialog, setDialog] = useState<Dialog>();
  const [importing, setImporting] = useState<{destination:string; here:boolean; pinnedChat?:Conversation}>();
  const [backup,setBackup]=useState<string>();
  const openBackup=(id="root")=>{setMobile(false); closeFinder(); setBackup(id);};
  const [prefs, setPrefs] = useState(initial);
  const [darkSystem, setDarkSystem] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [galleries]=useState<GalleryPositions>(()=>new Map());
  const {visitEntry,registerBack,leaveReader}=useOverlayBack(!!items,setMobile,setActive);
  const expandButton=useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  const crumbs = useRef<HTMLElement>(null);
  const [marks,setMarks] = useState<Marks>(new Map());
  const [finder,setFinder] = useState<{mode:FinderMode; scope:string; session:number}>();
  const session = useRef(0);
  const [target,setTarget] = useState<Target>();
  const libraryKey = items?.map(i=>i.kind==="conversation"?i.id+":"+i.imports?.length:"").sort().join(",") ?? "";
  const worker = useSearchWorker(libraryKey);
  useEffect(()=>{
    if (!mobile) return;
    const desktop=matchMedia("(min-width: 768px)");
    const resize=()=>{if(desktop.matches) setMobile(false);};
    const workspace=expandButton.current?.closest(".workspace");
    workspace?.querySelector<HTMLButtonElement>(".rail button[title='Close sidebar']")?.focus();
    desktop.addEventListener("change",resize);
    return ()=>{
      desktop.removeEventListener("change",resize);
      if (!desktop.matches && !document.querySelector("dialog[open]")) expandButton.current?.focus();
    };
  },[mobile]);

  function closeFinder() {
    setTarget(undefined);
    setFinder(undefined);
  }
  function find(mode:FinderMode,scope="root") {
    setTarget(undefined);
    setMobile(false);
    setFinder({mode,scope,session:++session.current});
  }
  useEffect(()=>{
    const subscription = bookmarks.subscribe({
      next:keys=>{
        const next: Marks = new Map();
        for (const [id,n] of keys) {
          if (!next.has(id)) next.set(id,new Set());
          next.get(id)!.add(n);
        }
        setMarks(next);
      },
      error:()=>setError("Could not load bookmarks."),
    });
    function shortcut(e:KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="k" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        find("search");
      }
    }
    window.addEventListener("keydown",shortcut);
    return ()=>{subscription.unsubscribe(); window.removeEventListener("keydown",shortcut);};
  },[]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("pastchats-ui");
      if (saved) {
        const value=JSON.parse(saved);
        setPrefs({theme:["light","dark","system"].includes(value.theme)?value.theme:"system",
          width:Number.isFinite(value.width)?clamp(value.width):initial.width,collapsed:value.collapsed===true});
      }
    } catch { /* Preferences are optional. */ }
    const sync = () => {
      setActive(location.hash.slice(1) || "root");
      setMobile(false);
    };
    sync();
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const syncTheme = () => setDarkSystem(scheme.matches);
    syncTheme();
    scheme.addEventListener("change", syncTheme);
    window.addEventListener("hashchange", sync);
    const sub = library.subscribe({
      next: rows => setItems(rows.sort((a, b) => {
        if (a.kind === "platform" && b.kind === "platform") return platformIds.indexOf(a.platform) - platformIds.indexOf(b.platform);
        if (a.kind==="platform" || b.kind==="platform") return a.kind==="platform"?-1:1;
        return Number(a.kind === "conversation") - Number(b.kind === "conversation") || a.name.localeCompare(b.name);
      })),
      error: () => setError("Cannot open your library. Allow browser storage and reload this page."),
    });
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/app/sw.js",{updateViaCache:"none"}).then(registration => {
        const installing = registration.installing;
        installing?.addEventListener("statechange", () => {
          if (installing.state === "redundant" && !registration.active) {
            setError("Offline setup failed. Reload while connected to try again.");
          }
        });
      }).catch(() => setError("Offline mode is unavailable in this browser."));
    }
    return () => {
      sub.unsubscribe();
      scheme.removeEventListener("change", syncTheme);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  function update(changes: Partial<typeof prefs>) {
    const next = { ...prefs, ...changes };
    setPrefs(next);
    try { localStorage.setItem("pastchats-ui", JSON.stringify(next)); } catch { /* Session only. */ }
  }

  useEffect(()=>{ if (items) removeOldPositions(new Set(items.map(i=>i.id))); },[items]);
  useEffect(()=>{
    for (const id of galleries.keys()) if (!info.byId.has(id)) galleries.delete(id);
  },[galleries,info]);
  const current = items?.find(i => i.id === active);
  const path = useMemo(() => items ? pathTo(items, current) : [], [items, current]);
  const ancestors = useMemo(() => path.map(i => i.id), [path]);
  useEffect(() => {
    const nav = crumbs.current;
    if (!nav) return;
    const reveal = () => { nav.scrollLeft = nav.scrollWidth; };
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    reveal();
    return () => observer.disconnect();
  }, [active, current?.name, !!items]);
  const conversation = current?.kind === "conversation" ? current : undefined;
  const parentId = conversation?.parentId || current?.id || "";
  function openImport(here=false, pinnedChat?:Conversation) {
    setMobile(false);
    setImporting({destination:pinnedChat?.parentId ?? parentId,here,pinnedChat});
  }
  const conversationId = conversation?.id;
  useEffect(()=>{
    if (target && target.id !== conversationId) closeFinder();
  },[conversationId,target]);
  useEffect(() => {
    if (conversationId) applyAction({ type: "open", id: conversationId }).catch(() => setError("Could not update recent conversations."));
  }, [conversationId]);

  function navigate(id: string) {
    closeFinder();
    visitEntry(id);
    setMobile(false);
  }

  function actions(item: Item) {
    return <div className="row-actions flex shrink-0">
      <Actions label={"Actions for "+item.name+(info.numbers.has(item.id)?" · "+info.numbers.get(item.id):"")}>
        {item.kind==="conversation" && item.platform==="whatsapp" && item.summary &&
          <button onClick={()=>openImport(false,item)}><Import/>Import more messages</button>}
        {item.kind==="conversation" && <button onClick={()=>applyAction({type:"favorite",id:item.id})
          .catch(()=>setError("Could not update favorites."))}><Star/>{item.favorite?"Remove from favorites":"Add to favorites"}</button>}
        <button onClick={()=>openBackup(item.id)}><HardDrive/>{item.kind==="conversation"?"Back up conversation":"Back up folder"}</button>
        {item.kind!=="platform" && <>
        <button onClick={()=>setDialog({type:"rename",item})}><Pencil/>Rename</button>
        <button onClick={()=>setDialog({type:"move",item})}><FolderInput/>Move</button>
        <button className="delete-action" onClick={()=>setDialog({type:"delete",item})}><Trash2/>Delete</button>
        </>}
      </Actions>
    </div>;
  }

  if (!items) return <main className="p-8" role="status">{error || "Opening library…"}</main>;
  const recent = items.filter((i): i is Conversation => i.kind === "conversation" && !!i.lastOpenedAt)
    .sort((a,b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 8);
  const children = items.filter(i => i.parentId === (current?.id || "root"));

  function table(rows: Item[], heading: string) {
    return <section className="listing">
      <div className="label">{heading}<span className="ml-auto">{rows.length}</span></div>
      <div className="file-table">
        {rows.map(item => {
          const isChat = item.kind === "conversation";
          const Icon = isChat ? MessageSquare : Folder;
          const number=info.numbers.get(item.id);
          const details=[isChat && !current && platforms[item.platform],info.count(item),isChat && number && chatDates(item)].filter(Boolean).join(" · ");
          return <div className="file-row flex items-center" key={item.id}>
            <button className="grow min-w-0" onClick={() => navigate(item.id)} title={item.name}>
              <Icon className="accent"/>
              <span className={"file-label"+(isChat?" chat-label":"")}>
                <span className="file-name"><bdi className="truncate">{item.name}</bdi>
                  {number && <small>{number}</small>}
                  {isChat && item.favorite && <Star className="accent" fill="currentColor" aria-label="Favorite"/>}
                </span>
                <small>{details}</small>
              </span>
              {item.kind === "platform" && <ChevronRight/>}
            </button>
            {item.kind!=="platform" && actions(item)}
          </div>;
        })}
        {!rows.length && <p>{current ? "This folder is empty." : "Conversations you open will appear here."}</p>}
      </div>
    </section>;
  }

  const emptyLibrary=!current && items.every(i=>i.kind==="platform");
  const theme = prefs.theme === "system" && darkSystem ? "dark" : prefs.theme;
  return <div className={`workspace ${theme} ${mobile ? "mobile-open" : ""} ${prefs.collapsed ? "collapsed" : ""}`}
    onKeyDown={e => { if (e.key === "Escape") setMobile(false); }}>
    {mobile && <button className="shade md:hidden" aria-label="Dismiss sidebar" onClick={() => setMobile(false)}/>}
    <Sidebar items={items} info={info} active={current?.id || "root"} ancestors={ancestors} recent={recent} width={prefs.width}
      theme={prefs.theme} navigate={navigate} changeTheme={theme => update({ theme })}
      importChat={()=>openImport(false,conversation?.summary ? undefined : conversation)} backup={()=>openBackup()}
      find={find} bookmarkCount={Array.from(marks.values()).reduce((n,set)=>n+set.size,0)}
      close={() => matchMedia("(min-width: 768px)").matches ? update({ collapsed: true }) : setMobile(false)}
      />
    <div className="resizer" role="separator" aria-orientation="vertical" aria-label="Sidebar width" tabIndex={0}
      aria-valuemin={224} aria-valuemax={420} aria-valuenow={prefs.width}
      onKeyDown={e => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") update({ width: clamp(prefs.width + (e.key === "ArrowLeft" ? -8 : 8)) });
      }}
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setPrefs(p => ({ ...p, width: clamp(e.clientX) })); }}
      onPointerUp={() => update({ width: prefs.width })} onDoubleClick={() => update({ width: 264 })}/>
    <main className="grow min-w-0 flex flex-col" inert={mobile}>
      <header className="bar">
        <button ref={expandButton} title="Open sidebar" className="expand" aria-expanded={mobile} onClick={() => matchMedia("(min-width: 768px)").matches ? update({ collapsed: false }) : setMobile(true)}><PanelLeftOpen/></button>
        <nav className="crumbs" ref={crumbs} aria-label="Breadcrumb">
          {!!path.length && <button className="mobile-parent" title={conversation?.summary ? "Back" : "Back to "+(path.at(-2)?.name ?? "My Archives")}
            onClick={()=>{if (!leaveReader()) navigate(path.at(-2)?.id ?? "root");}}><ChevronLeft/></button>}
          <button onClick={() => navigate("root")}>My Archives</button>
          {path.map(i => <span key={i.id} className="inline-flex items-center gap-1">
            <ChevronRight/><button onClick={() => navigate(i.id)} title={i.name}><bdi className="truncate">{i.name}</bdi>
              {info.numbers.has(i.id) && <small>{info.numbers.get(i.id)}</small>}
            </button>
          </span>)}
        </nav>
        <button title={conversation && !conversation.summary ? "No messages to search" : "Search messages"} className="find-open"
          disabled={!!conversation && !conversation.summary} onClick={()=>find("search",current?.id)}>
          <Search/><span>{conversation ? "Search chat" : current && !conversation ? "Search folder" : "Search"}</span>
        </button>
        <button className="compact-action" title="Bookmarks" onClick={()=>find("bookmarks")}><Bookmark/></button>
        {current && actions(current)}
      </header>
      {error && <p role="alert" className="px-4 py-2">{error}</p>}
      {finder && <Finder key={finder.session+libraryKey} items={items} info={info} marks={marks} mode={finder.mode}
        initialScope={finder.scope} worker={worker} close={closeFinder} visit={hit=>{
          visitEntry(hit.id);
          setTarget(hit);
        }}/>}
      {conversation?.summary ? <Timeline key={conversation.id+":"+conversation.imports?.length} conversation={conversation} summary={conversation.summary}
        registerBack={registerBack} galleries={galleries} closeFinder={closeFinder}
        marks={marks.get(conversation.id)} target={target} jump={()=>find("jump",conversation.id)}/> :
      <div className="grow overflow-auto p-5 sm:p-8" key={active}>
        <div className="max-w-4xl mx-auto">
          <div className="intro flex flex-wrap items-end justify-between gap-4">
            <div><h1 dir="auto">{current?.name ?? "Chat Archive Library"}</h1>
              <p>{conversation ? platforms[conversation.platform] + " · 0 messages" : current ? "" : "Import a chat export or restore a backup."}</p>
            </div>
            {!conversation && <div className="flex flex-wrap gap-2">
              <button className={current ? "btn primary" : "btn primary compact-action"} onClick={()=>openImport(!!current)}>
                <Import/>{current ? "Import here" : "Import chat"}
              </button>
              <Actions label="Create new" trigger={<><Plus/>New</>}>
                <button onClick={() => setDialog({ type: "create", kind: "folder", parentId })}><FolderPlus/>New folder</button>
                <button onClick={() => setDialog({ type: "create", kind: "conversation", parentId })}><MessageSquarePlus/>New conversation</button>
              </Actions>
            </div>}
          </div>
          {conversation ? <div className="empty-chat">
            <MessageSquare/><h2>No messages yet</h2>
            <button className="btn primary mt-3" onClick={()=>openImport(false,conversation)}><Import/>Import chat</button>
          </div> : <>
            {emptyLibrary && <div className="welcome-actions">
              <button className="btn" onClick={()=>openBackup()}><HardDrive/>Restore backup</button>
              <ExportHelp/>
            </div>}
            {table(children, current ? "Contents" : "Platforms")}
            {!current && recent.length>0 && table(recent, "Recent archives")}
          </>}
          <div className="notice flex items-start gap-2">
            <LockKeyhole/><p>Anyone using this profile can read your chats. Browser storage can be erased. Keep a separate copy. Backups are unencrypted.</p>
          </div>
          {!emptyLibrary && <>
            <button className="btn mt-3 compact-action" onClick={()=>openBackup()}><HardDrive/>Backup &amp; storage</button>
            <ExportHelp platform={current?.platform}/>
          </>}
        </div>
      </div>}
    </main>
    {backup && <BackupDialog items={items} info={info} initial={backup} close={()=>setBackup(undefined)}
      bookmarks={Array.from(marks.values()).reduce((n,set)=>n+set.size,0)}/>}
    {importing && <ImportDialog key={importing.pinnedChat?.id ?? "new"} items={items} info={info} {...importing}
      newChat={()=>setImporting({destination:importing.destination,here:false})} close={() => setImporting(undefined)}
      done={id => { setImporting(undefined); navigate(id); }}/>}
    {dialog && <EntryDialog dialog={dialog} items={items} info={info} close={() => setDialog(undefined)}
      done={id => { setDialog(undefined); if (id) navigate(id); }}/>}
  </div>;
}
