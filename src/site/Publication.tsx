import { Archive, Camera, ArrowRight, ArrowUpRight, LockKeyhole, MessageCircle, Phone, Send, Zap } from "lucide-react";
import { platformIds, platforms, type Platform } from "@/core/platforms";
import { guides } from "./guides";
import resources from "./resources.json";

export function Publication({ children, library }: { children: React.ReactNode; library?: Platform }) {
  return <div className="publication mx-auto">
    <header className={`sitebar flex items-center justify-between${library ? " guide-bar" : ""}`}>
      <a href="/" className="brand flex items-center gap-2"><Archive size={24} />PastChats</a>
      <nav className="flex items-center gap-8" aria-label="Site">
        <a className="hidden sm:inline" href="/#platforms">Platforms</a>
        <a href="/guides/">Export guides</a>
        <a className="hidden sm:inline" href="/privacy/">Privacy</a>
        <a className="hidden md:inline" href="/support/">Help</a>
        <a href={library ? `/app/#${library}` : "/app/"} className="btn outline-btn">Open library <ArrowUpRight size={16}/></a>
      </nav>
    </header>
    <main>{children}</main>
    <footer id="privacy" className="flex items-start gap-3">
      <LockKeyhole size={18} className="shrink-0 mt-0.5"/>
      <div className="min-w-0"><strong>How PastChats handles your data</strong>
        <p>PastChats stores chats in this browser profile and searches them locally. The host receives ordinary page and update requests, including your IP address. PastChats does not send it your chats or searches.</p>
        <p>Anyone with access to this profile may be able to read your library. Clearing site data or running low on storage can erase it. Keep separate copies. Backups are unencrypted.</p>
        <p>Copying, sharing or saving files can put data in other apps or synced storage. External links open other sites.</p>
        <nav aria-label="Help and policies" className="resource-links">
          {Object.entries(resources).map(([path,label]) => <a key={path} href={path}>{label}</a>)}
        </nav>
      </div>
    </footer>
  </div>;
}

export function Mark({ id }: { id: Platform }) {
  return <span className={`mark ${id}`} aria-hidden>
    {id === "instagram" ? <Camera size={25}/> : id === "telegram" ? <Send size={23} fill="currentColor"/> :
      <><MessageCircle size={28} fill={id === "messenger" ? "currentColor" : "none"}/>
        {id === "whatsapp" ? <Phone size={12} fill="currentColor"/> : <Zap size={16} color="#fbfaf8" fill="#fbfaf8"/>}</>}
  </span>;
}

export function Platforms({ index = false }: { index?: boolean }) {
  return <div className="platform-list grid sm:grid-cols-2 lg:grid-cols-4">
    {platformIds.map(id => <a className="platform-link" key={id} href={index ? `/guides/${id}/` : `/${id}/`}>
      <Mark id={id}/>
      <div className="grow"><strong>{platforms[id]}</strong><p>{guides[id].format}</p></div>
      <ArrowRight size={18}/>
    </a>)}
  </div>;
}
