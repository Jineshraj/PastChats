import { platformIds, platforms } from "@/core/platforms";
import { guides } from "@/site/guides";
import { Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";

export const metadata = pageMeta("/compatibility/", "Supported formats and limits", "Check export formats, timestamps, file sizes, browser storage and media support before importing a chat into PastChats.");

export default function Compatibility() {
  return <Publication><article className="article">
    <h1>Supported formats and limits</h1>
    <p>Only WhatsApp can merge new messages into an existing chat. Importing another platform’s conversation again creates a separate copy.</p>
    {platformIds.map(id => <section key={id}>
      <h2>{platforms[id]}</h2>
      <p>{guides[id].compatibility}</p>
      <p><a href={`/guides/${id}/`}>{platforms[id]} export guide</a></p>
    </section>)}
    <h2>Files and media</h2>
    <p>Use up to 32 MiB of UTF-8 transcripts and 250,000 messages per import, counted before chat selection. For attachments, include the original media folders. Photos, audio and video depend on your browser’s decoders. Saved originals remain available for download.</p>
    <p>Choose one standard ZIP up to 1 GiB both on disk and expanded, with up to 10,000 entries and 128 MiB per file. Split, encrypted and ZIP64 archives are unsupported. A phone may run out of memory below these limits. Try a shorter date range or export without media.</p>
    <h2>Browsers and backups</h2>
    <p>Use a current browser with local storage enabled in a regular profile. Private browsing can discard your library. Wait for <strong>Ready offline</strong> before disconnecting. Installation, sharing and direct file saving vary by device.</p>
    <p>Use <strong>Restore backup</strong> for a <code>.pastchats.zip</code> file. A backup can contain up to 2 GiB and 32,768 entries including metadata. Downloads can run out of memory. Try smaller folders or direct writing where available. <a href="/support/">Get help with a backup</a>.</p>
  </article></Publication>;
}
