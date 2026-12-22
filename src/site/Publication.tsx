import { Archive, ArrowRight, ArrowUpRight, LockKeyhole, MessageCircle, Phone, Send, Zap } from "lucide-react";
import { platformIds, platforms, type Platform } from "@/core/platforms";
import { guides } from "./guides";

export function Publication({ children }: { children: React.ReactNode }) {
  return <div className="publication mx-auto">
    <header className="sitebar flex items-center justify-between">
      <a href="/" className="brand flex items-center gap-2"><Archive size={24} />PastChats</a>
      <nav className="flex items-center gap-8" aria-label="Site">
        <a className="hidden sm:inline" href="/#platforms">Platforms</a>
        <a href="/guides/">Export guides</a>
        <a className="hidden sm:inline" href="/#privacy">Privacy</a>
        <a href="/app/" className="btn outline-btn">Open library <ArrowUpRight size={16}/></a>
      </nav>
    </header>
    <main>{children}</main>
    <footer id="privacy" className="flex items-start gap-3">
      <LockKeyhole size={18} className="shrink-0 mt-0.5"/>
      <div><strong>Private on this device</strong>
        <p>Clearing browser data or running low on storage can erase your library. Keep independent copies of your exports. PastChats backups are unencrypted, so store them privately.</p>
      </div>
    </footer>
  </div>;
}

export function Mark({ id }: { id: Platform }) {
  return <span className={`mark ${id}`} aria-hidden>
    {id === "telegram" ? <Send size={23} fill="currentColor"/> :
      <><MessageCircle size={28} fill={id === "messenger" ? "currentColor" : "none"}/>
        {id === "whatsapp" ? <Phone size={12} fill="currentColor"/> : <Zap size={16} color="#fbfaf8" fill="#fbfaf8"/>}</>}
  </span>;
}

export function Platforms({ index = false }: { index?: boolean }) {
  return <div className="platform-list grid md:grid-cols-3">
    {platformIds.map(id => <a className="platform-link" key={id} href={index ? `/guides/${id}/` : `/${id}/`}>
      <Mark id={id}/>
      <div className="grow"><strong>{platforms[id]}</strong><p>{index || id==="whatsapp"?guides[id].format:"Folders only"}</p></div>
      <ArrowRight size={18}/>
    </a>)}
  </div>;
}
