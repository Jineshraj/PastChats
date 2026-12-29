import { useEffect, useState, type CSSProperties } from "react";
import { Bookmark, Search, HardDrive } from "lucide-react";
import { Archive, ChevronRight, Clock, FolderClosed, FolderOpen, Home, Import, Lock, MessageSquare, Monitor, Moon, PanelLeftClose, Star, Sun } from "lucide-react";
import { type Conversation, type Item } from "@/core/library";
import type { LibraryInfo } from "@/core/libraryInfo";
import { platforms } from "@/core/platforms";
import { PagedItems } from "./PagedItems";
import { useOnline } from "./ExportHelp";

export type Theme = "light" | "dark" | "system";
type Props = {
  offline: ReturnType<typeof import("./useOfflineStatus").useOfflineStatus>;
  backup:()=>void;
  find: (mode:"bookmarks"|"search")=>void;
  bookmarkCount: number;
  items: Item[];
  info: LibraryInfo;
  active: string;
  ancestors: string[];
  recent: Conversation[];
  width: number;
  theme: Theme;
  importChat: () => void;
  close: () => void;
  navigate: (id: string) => void;
  changeTheme: (theme: Theme) => void;
};

export function Sidebar({ offline, items, info, active, ancestors, recent, width, theme, close, navigate, changeTheme, importChat, find, bookmarkCount, backup }: Props) {
  const [expanded, setExpanded] = useState<string[]>(["root"]);
  const connected=useOnline();
  useEffect(() => {
    setExpanded(open => [...new Set([...open, "root", ...ancestors])]);
  }, [ancestors]);
  const favorites = items.filter(i => i.kind === "conversation" && i.favorite);
  const byParent = new Map<string, Item[]>();
  for (const i of items) {
    if (!byParent.has(i.parentId)) byParent.set(i.parentId, []);
    byParent.get(i.parentId)!.push(i);
  }
  function row(entry: Item, level = 0, flat = false) {
    const { id, name, kind } = entry;
    const children = byParent.get(id) || [];
    const open = expanded.includes(id);
    const Icon = kind === "conversation" ? MessageSquare : open && children.length ? FolderOpen : FolderClosed;
    return <div key={id}>
      <div className={"tree-row " + (active === id ? "selected" : "")} style={{ paddingLeft: Math.min(level, 8) * 13 + 3 }}>
        {!flat && (children.length ? <button aria-expanded={open} aria-label={`Toggle ${name}`} onClick={() =>
          setExpanded(open ? expanded.filter(x => x !== id) : [...expanded, id])}>
          <ChevronRight className={open ? "rotate-90" : ""}/>
        </button> : <span className="w-5 shrink-0"/>)}
        <button className="grow min-w-0" onClick={() => navigate(id)} title={name}>
          <Icon className={kind === "platform" ? "accent" : ""}/><bdi className="truncate">{name}</bdi>
          {info.numbers.has(id) && <small>{info.numbers.get(id)}</small>}
          {flat && <small className="ml-auto">{platforms[entry.platform]}</small>}
        </button>
      </div>
      {!flat && open && children.length>0 && <PagedItems rows={children} active={ancestors} label={name}>
        {i=>row(i,level+1)}
      </PagedItems>}
    </div>;
  }
  return <aside className="rail" style={{ "--width": width + "px" } as CSSProperties}>
    <div className="bar">
      <button onClick={() => navigate("root")} className="min-w-0">
        <Archive className="accent"/><strong>PastChats</strong><span className="brand-suffix">Archives</span>
      </button>
      <button title="Close sidebar" onClick={close}><PanelLeftClose/></button>
    </div>
    <div className="rail-actions grid gap-1.5">
      <button className="btn primary" onClick={importChat}><Import/>Import chat</button>
    </div>
    <nav className="grow p-2 overflow-auto" aria-label="Archive library">
      {active!=="root" && <button className="tree-row w-full" onClick={()=>find("search")}><Search/>Search all archives</button>}
      <button className="tree-row w-full mb-2" onClick={()=>find("bookmarks")}><Bookmark/>Bookmarks<span className="ml-auto">{bookmarkCount}</span></button>
      {[{ name: "Favorites", Icon: Star, list: favorites }, { name: "Recent", Icon: Clock, list: recent }].map(({ name, Icon, list }) =>
        list.length>0 && <details open key={name}>
          <summary className="label"><Icon/>{name}<span className="ml-auto">{list.length}</span></summary>
          <PagedItems rows={list} active={ancestors} label={name}>{item=>row(item,0,true)}</PagedItems>
        </details>)}
      <div className="label">Library</div>
      <button className={"tree-row w-full " + (active === "root" ? "selected" : "")} onClick={() => navigate("root")}>
        <Archive/>My Archives
      </button>
      {byParent.get("root")?.map(i => row(i))}
    </nav>
    <button className="tree-row mx-2 mb-1" onClick={backup}><HardDrive/>Backup &amp; storage</button>
    <div className="rail-footer flex flex-wrap items-center gap-2">
      {offline.update && <p role="status" className="w-full"><strong>Update ready.</strong> Finish your work, close all PastChats tabs and app windows, then reopen.</p>}
      <Lock/>
      <div role="status" className="flex-1" data-offline={offline.status}>
        Local storage
        <div>{offline.status === "ready" ? "Ready offline at /app/" :
          offline.status === "checking" ? "Checking offline access…" :
          offline.status === "repairing" ? "Repairing offline access…" :
          connected ? "Offline access unavailable. Finish work and reopen all tabs to retry." :
          "Reconnect to repair offline access."}</div>
      </div>
      {connected ? <a href="/" title="PastChats home" className="ml-auto" target="_blank" rel="noreferrer"><Home/></a>
        : <span role="status" title="Home needs internet" className="ml-auto">Offline</span>}
      <label className="theme" title="Appearance">
        {theme === "system" ? <Monitor/> : theme === "dark" ? <Moon/> : <Sun/>}
        <select aria-label="Appearance" value={theme} onChange={e => changeTheme(e.target.value as Theme)}>
          <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
        </select>
      </label>
    </div>
  </aside>;
}
