import { Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";

export const metadata = pageMeta("/privacy/", "Privacy policy", "Where PastChats keeps your library, what the site host receives, and how to protect or remove your local data.");

export default function Privacy() {
  return <Publication><article className="article">
    <h1>Privacy policy</h1>
    <p>PastChats reads the files you choose in your browser. You can use the library without creating an account. PastChats has no server copy of your chats to recover.</p>
    <h2>What stays in your browser?</h2>
    <p>Your browser stores imported messages, participants, attachments, filenames, bookmarks and search indexes in a local database. It also keeps preferences, reading positions and files needed to run the workspace offline.</p>
    <p>PastChats processes imports and searches locally. It does not send your library or search terms to the site host, fetch remote chat media or run analytics in the workspace.</p>
    <h2>When does the site connect?</h2>
    <p>Loading pages, checking for updates and repairing missing app files make web requests. Our beta host, Cloudflare, receives connection information such as your IP address, browser information and requested file paths. See <a href="https://www.cloudflare.com/privacypolicy/" rel="noreferrer">Cloudflare’s privacy policy</a>.</p>
    <p>When you open outside links, including help sites and GitHub, those sites receive their own requests. Public issue reports are visible to others. <a href="/support/#feedback">Report a problem safely</a>.</p>
    <h2>Who can read my library?</h2>
    <p>Anyone who can use your browser profile may be able to open it. Use a private device profile and a screen lock. Copying, sharing and downloading can send content to other apps, clipboard history or synced folders. Portable backups are unencrypted.</p>
    <h2>How do I remove my data?</h2>
    <p>Delete individual chats or folders from their action menus. Clearing this site’s data in your browser can erase the entire library and offline files. Save and verify any backups you want to keep first. Low storage can also cause data loss.</p>
    <p>Remove original exports, downloads, shared copies and backups separately from wherever you saved them. Check other profiles and Home Screen installations too.</p>
  </article></Publication>;
}
