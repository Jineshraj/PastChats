import { ArrowRight, BookOpen } from "lucide-react";
import { Platforms, Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";

export const metadata = pageMeta(
  "/",
  "PastChats — Private Chat Viewer for Exported Messages",
  "Open, search and back up WhatsApp, Telegram, Messenger and Instagram chat exports in your browser. Your chats stay on your device. No account required.",
);

export default function Home() {
  return <Publication>
    <section className="hero grid md:grid-cols-[1.12fr_1fr] items-center">
      <div>
        <h1>A private library<br/>for <em>your chats.</em></h1>
        <p>Read, search and back up WhatsApp, Telegram, Messenger and Instagram exports in your browser. PastChats processes your chats locally without uploading them. No account required.</p>
        <div className="flex gap-6 items-center flex-wrap">
          <a className="btn primary" href="/app/">Open library <ArrowRight size={17}/></a>
          <a className="inline-flex items-center gap-2" href="/guides/"><BookOpen size={17}/>Export guides</a>
        </div>
      </div>
      <div className="illustration" aria-hidden="true"/>
    </section>
    <section id="platforms">
      <h2>Supported chat exports</h2>
      <Platforms/>
      <p className="preview-note">Device backups and HTML are unsupported. For media, keep the original folders in one ZIP. Only WhatsApp supports adding messages to an existing chat. <a href="/compatibility/">Check formats and limits</a></p>
    </section>
  </Publication>;
}
