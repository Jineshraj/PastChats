import { Platforms, Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";

export const metadata = pageMeta("/guides/", "Chat export guides", "Step-by-step instructions for saving WhatsApp, Telegram, Messenger and Instagram conversations on your own device.");

export default function Guides() {
  return <Publication><article className="article">
    <h1>Chat export guides</h1>
    <p>Choose your messaging app for export instructions. Keep the original download and use a ZIP to include local media.</p>
    <Platforms index/>
    <h2>Which files can I open?</h2>
    <p>Use a WhatsApp text export, Telegram Desktop’s <code>result.json</code> or <code>message_1.json</code> and its numbered parts from Facebook Messenger or Instagram. For a multipart chat, choose all its JSON files together.</p>
    <p>PastChats accepts one standard ZIP at a time. HTML, encrypted archives, split ZIP volumes and device backups are unsupported. <a href="/compatibility/">Check file limits and playback support</a>.</p>
    <p>To restore a <code>.pastchats.zip</code> backup, open <a href="/app/">your library</a> and choose <strong>Backup &amp; storage</strong>.</p>
  </article></Publication>;
}
