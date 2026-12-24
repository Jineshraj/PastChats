import { ArrowRight, BookOpen } from "lucide-react";
import { Platforms, Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";

export const metadata = pageMeta("/", "PastChats — Private chat archives", "Read, search and back up WhatsApp, Telegram and Messenger exports locally. Find export guides for WhatsApp, Telegram and Messenger. No account or cloud sync required.");

export default function Home() {
  return <Publication>
    <section className="hero grid md:grid-cols-[1.12fr_1fr] items-center">
      <div>
        <h1>A private library<br/>for <em>your chats.</em></h1>
        <p>Read, search and back up WhatsApp, Telegram and Messenger exports in your browser. PastChats processes your chats locally without uploading them. No account required.</p>
        <div className="flex gap-6 items-center flex-wrap">
          <a className="btn primary" href="/app/">Open library <ArrowRight size={17}/></a>
          <a className="inline-flex items-center gap-2" href="/guides/"><BookOpen size={17}/>Export guides</a>
        </div>
      </div>
      <div className="illustration" aria-hidden="true"/>
    </section>
    <section id="platforms">
      <h2>Explore by platform</h2>
      <Platforms/>
      <p className="preview-note">Choose WhatsApp TXT, Telegram or Messenger JSON, or a ZIP with local media.</p>
    </section>
  </Publication>;
}
