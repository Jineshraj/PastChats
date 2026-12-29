import { Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";
import { version } from "../../../package.json";

export const metadata = pageMeta("/releases/", "Release notes", "What’s included in the PastChats beta, recent changes for mobile readers and how to update safely.");

export default function Releases() {
  return <Publication><article className="article">
    <h1>Release notes</h1>
    <h2>PastChats {version} beta</h2>
    <p>Read and search local exports from WhatsApp, Telegram, Messenger and Instagram. Browse saved media, bookmark messages and move your library with a portable backup.</p>
    <h2>Recent changes</h2>
    <p>Find folders and chats by name. Return to your search results after opening a message. Review multiple conversations before importing, and check what a backup contains before restoring it.</p>
    <p>The <a href="/guides/">export guides</a> now separate preparing files from importing them. See <a href="/compatibility/">compatibility</a> for limits and <a href="/support/">help</a> for troubleshooting.</p>
    <h2>Updating safely</h2>
    <p>Save a private backup before updating. When the sidebar shows <strong>Update ready</strong>, finish active work and close every PastChats tab and installed window. Reopen the same address in the same profile. Keep site data intact.</p>
  </article></Publication>;
}
