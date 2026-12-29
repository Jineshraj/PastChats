import { Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";

export const metadata = pageMeta("/support/", "Help and feedback", "Troubleshoot missing conversations, file imports, backups and offline access. Learn how to report problems without sharing private chats.");

export default function Support() {
  return <Publication><article className="article">
    <h1>Help and feedback</h1>
    <p><strong>Library looks empty?</strong> Keep the original app installed and leave site data intact. Check the exact web address, browser profile and Home Screen app you used to import.</p>
    <h2>Common questions</h2>
    <details><summary>How do I move my library?</summary>
      <p>In the original library, open <strong>Backup &amp; storage</strong>, select <strong>Full library</strong> and save the ZIP privately. It is unencrypted. Check that the download finished.</p>
      <p>At the new address or on the new device, choose <strong>Restore backup</strong>. Check the date and counts, then choose <strong>Restore copies</strong> once. Verify messages, media and bookmarks. Keep the original library and ZIP until you have checked everything. A new address starts with separate storage.</p>
    </details>
    <details><summary>Why won’t my export open?</summary>
      <p>Check the <a href="/guides/">export instructions</a> for your app. Select all numbered JSON parts of one conversation together. Use <strong>Restore backup</strong> for a <code>.pastchats.zip</code> file. If a phone runs out of memory, export fewer days or leave out media.</p>
    </details>
    <details><summary>Why are files missing or won’t they play?</summary>
      <p>Open the chat’s health report. A transcript alone has no media files. Check the original ZIP for the named file and its folders. If a saved file cannot play, download the original and try a trusted compatible player.</p>
    </details>
    <details><summary>What if a backup fails?</summary>
      <p>Keep your library and any previous backup. Check free space and try backing up smaller folders separately. Choose direct writing where available. If verification fails, use another trusted copy. Checksums detect changes but cannot identify who made a backup.</p>
    </details>
    <details><summary>How do I use PastChats offline or update it?</summary>
      <p>Open the library online and look for <strong>Ready offline</strong> in the sidebar. Reconnect and reopen it if setup is incomplete. Public pages need a connection. For an update, finish active work, save a backup, close all PastChats tabs and app windows, then reopen the same address.</p>
    </details>
    <h2 id="feedback">Report a problem</h2>
    <p><strong>GitHub issues are public.</strong> Use a made-up example. Include the <a href="/releases/">version</a>, browser, operating system, file type, approximate size, steps and what you expected to happen.</p>
    <p>Leave out names, private links, chat text, files, backups and screenshots of your library. Avoid posting sensitive security details.</p>
    <p><a href="https://github.com/Jineshraj/PastChats/issues" rel="noreferrer">View or report issues on GitHub</a></p>
  </article></Publication>;
}
