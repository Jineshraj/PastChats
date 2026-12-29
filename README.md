# PastChats

[Open the public beta](https://pastchats.pages.dev/) · [Export guides](https://pastchats.pages.dev/guides/) · [Help and feedback](https://pastchats.pages.dev/support/)

Already using the [original beta](https://pastchats-beta-e7wic9tkwx.pages.dev/app/)? Your library stays at that address in the same browser profile. To move it, [back up and restore your library](docs/domain-migration.md). Keep the unencrypted backup private.

PastChats is a browser-local conversation library. Import [Instagram DMs](docs/instagram-import.md), [Messenger JSON parts and ZIPs](docs/messenger-import.md), [Telegram Desktop JSON and ZIPs](docs/telegram-import.md) or WhatsApp TXT and ZIP exports from Android and iPhone. Search across archives, bookmark messages and share selected text. The read-only timeline includes attachment galleries and health reports. Use **Backup & storage** to save or restore a portable copy. Keep original exports and independent copies outside the browser.

See the [public launch checklist](docs/launch-checklist.md) for candidate verification, physical device checks and migration safeguards.

## Run locally

Use Node 22.15 or newer in the Node 22 line and npm. From the project folder, run the following commands.

```sh
npm ci
npm run build
npm test
npm run typecheck
npm run preview
```

Open [the public site](http://127.0.0.1:3000/) or [the workspace](http://127.0.0.1:3000/app/). Use `npm run dev` for hot reload on a separate origin from the production preview. Service worker registration is production-only. An existing worker can keep serving the old build until all workspace tabs close. The preview script serves static files from `out/` on loopback. It has no data endpoints.

The Node test runner uses TypeScript stripping. The static export checks need a build first. They show as skipped without one.

## What to try

1. Open WhatsApp and choose **New → New folder**. Try a name such as **കുടുംബം 🌻**.
2. Choose **Import chat** and select `tests/fixtures/android.txt` or `tests/fixtures/Family.zip`. Check the date order, warnings, available space and destination before saving. Switch **My Perspective**, then reload the tab. For the ZIP, open **Media**, **Audio**, **Documents**, **Links** and **Health**. This example includes intentionally missing and damaged files.
3. Use **Move** to return the conversation to WhatsApp. Navigate via the folder tree, breadcrumbs and browser Back.
4. Drag the desktop sidebar edge or use its arrow keys. Double-click to reset. Use the appearance selector for system, light or dark mode.
5. Wait for **Ready offline** in the sidebar after the first online visit. Stop the local preview and reload the same `/app/` URL. Import `tests/fixtures/ios.txt` offline. Public pages require the host.
6. Open **Search all archives** with Ctrl+K or Cmd+K. Search for **🌻**, try a sender or date filter, open a result and step through the matches. The header search starts in the current chat or folder.
7. Open **Message actions** (•••) to bookmark, copy, share or select a message. Once you select one, use the squares to add more. Try **Bookmarks** and **Jump to date**. Use **Focus** for a wider reading area and **− / Aa / +** to shrink, reset or enlarge the text. Reopen the conversation in the same browser to resume reading.
8. Select **Backup & storage** in the sidebar. Save a conversation, a folder or the full library to a private location. Try restoring in a separate browser profile. The backup is unencrypted. SHA-256 checks detect damage but cannot prove who made the file.
9. Import another export, select a conversation under **Import into**, and review the overlap before confirming. All incoming messages are kept by default. Only skip an overlap if you know it is the same set of messages.

See [transcript parsing](docs/whatsapp-import.md), [ZIP and media handling](docs/zip-import.md), [search, bookmarks and sharing](docs/search.md) and [portable backup and incremental imports](docs/backup.md) for assumptions, measurements and limits. All three workers build automatically before development and production builds. During development, run `npm run worker` after editing worker dependencies and reload the workspace.

## Publishing

For the unlisted public beta, set `SITE_URL` to the assigned HTTPS origin and use `npm run build:beta`. Upload only the generated beta package's `out/` directory. The ordinary `npm run build:pages` export at the repository root includes a sitemap and permits indexing of public pages. Local `npm run build` defaults to `http://localhost:3000` for metadata. See [Pages setup and release checks](docs/cloudflare-pages.md).

## v0.1.0 beta

See the [beta notes and privacy review](docs/beta.md), [physical Android and iPhone checklist](docs/physical-device-checklist.md), [site address migration guide](docs/domain-migration.md), [staging procedure](docs/cloudflare-pages.md) and [Milestone 6 baseline](docs/release-readiness.md). The [unlisted beta](https://pastchats-beta-e7wic9tkwx.pages.dev/) supports WhatsApp TXT, Telegram Desktop JSON, Facebook Messenger JSON, Instagram DM JSON and standard ZIP archives with those transcripts and local media. HTML imports remain unavailable. Search indexing is disabled. Anyone with the URL can access the site.

**Browser storage is disposable.** Clearing site data, eviction or changing browser profiles can remove access. Keep originals separately. Portable backups are unencrypted and can contain all messages and media. Each new import and merge checks capacity for one conversation. Back up larger libraries in smaller scopes. See [format limits](docs/backup.md) for older chats and device constraints.

The original HTML design reference contains embedded images and stays local. It is excluded from Git and the static output. The export test verifies its SHA-256 when present. A fresh checkout works without it.

## Keeping private data out of Git

Keep real conversations and media outside this folder. The ignore rules exclude common exports, media, browser databases, credentials and build outputs. Only the named synthetic samples and their generator are allowed in `tests/fixtures/`. Never replace those samples with real data. Inspect `git diff --cached --stat` and the staged content before publishing. An ignore rule cannot protect a file already tracked by Git.
