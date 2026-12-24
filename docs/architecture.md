# PastChats architecture

## Static public pages and a local workspace

Next.js App Router produces static HTML for the home page, each platform overview, the guide index and each guide. Both dynamic segments use the same platform list to generate their paths. The sitemap lists only public pages. The workspace includes noindex metadata. Tree navigation uses URL fragments with fixed platform keys or random local IDs. A copied URL cannot transfer a conversation between profiles.

PastChats bundles Tailwind, Lucide and local Fontsource assets. IBM Plex Sans, IBM Plex Mono, Newsreader and the warm neutral colors follow the reference. Noto Sans Malayalam complements system Unicode and emoji fonts. The public illustration is an original local SVG. No tracking, CDN scripts, external font services, remote embeds or account workflows are used. Guide source links open only when clicked.

## Persistence and boundaries

- `src/core/library.ts` contains pure tree rules and change planning. A root is virtual. Three protected platform folders are seeded by Dexie on first creation. Moves stay within a platform. Duplicate sibling folder checks use NFC and lowercasing without rewriting original display names.
- `src/db/library.ts` owns PastChatsDB. Version 2 adds messages keyed by conversation ID and sequence to the existing folder and conversation tables. Recursive deletion checks the subtree count and removes associated messages in the same transaction.
- `src/features/library` subscribes to metadata with Dexie live queries. Message text stays in a separate table. The [WhatsApp](whatsapp-import.md), [Telegram Desktop](telegram-import.md) and [Messenger](messenger-import.md) parsers share one local import worker and ZIP safety checks. The timeline uses paged reads. Telegram and Messenger share JSON limits, selection, preview aggregation and one Dexie transaction for each batch. They attach only files referenced by selected chats. Optional per-message fields and the Messenger participant roster use the existing stores and keys.
- Local storage holds display theme, sidebar width, collapse preference, reading text size and a reading position per conversation. Each position uses an opaque conversation ID, message sequence and pixel offset. The workspace removes stale positions when conversations are deleted. These preferences stay in the browser and are excluded from portable backups. IndexedDB holds library records. Browser profiles, domains and ports have separate data. Clearing site data, browser eviction or private browsing can remove entries. No application-level encryption or permanent retention is promised.
- Version 3 adds separate asset metadata and original Blob tables keyed by conversation and entry index. A compound gallery index avoids reading binary data during navigation. Recursive deletion covers both tables. See [ZIP and media handling](zip-import.md) for the transaction boundary and resource limits.
- Version 4 adds one bookmark key per saved message and compact search pages for immutable transcripts. New imports commit those pages with messages. Existing conversations populate them on demand. Deleting an archive removes both stores' associated records in the same transaction. A separate worker builds a bounded in-memory trigram index. Only paged result snippets and visible timeline rows need full message reads. See [search, bookmarks and sharing](search.md).
- The workspace keeps search terms, results, selection and sharing preferences in memory. Only explicit actions send selected plain text to the clipboard or operating system share picker.
- Milestone 5 uses the existing Dexie stores. An optional import history on each conversation records append boundaries, overlap choices and source metadata. Merges keep old sequence numbers stable, invalidate the affected search pages and refresh the viewer and search worker. [Portable backups](backup.md) have an independent format version. Restore creates new IDs and rebuilds derived search pages on demand.

## Offline and deployment

The post-build script generates a versioned service worker from a fixed allowlist of application assets and the exported workspace HTML. It never caches arbitrary requests or user files. It is scoped to `/app/`. Installation happens after a successful online visit. Updates wait for existing clients to close. Public pages are outside this offline scope.

The post-build step removes hydration scripts and their preloads on the eight static publication routes. Keep these routes server-rendered with normal anchors. Revisit that transformation before introducing interactive components or changing the Next.js export format. The workspace retains its client runtime.

`scripts/headers.mjs` computes SHA-256 hashes of the exact inline Next.js bootstrap blocks in the exported workspace. The HTML gets an early CSP meta tag. The loopback preview and generated Pages `_headers` use the same policy with header-only framing protection. Scripts are limited to the origin and those hashes. React positioning and virtualization still require inline styles. Connections, frames, objects, base changes and form submissions are blocked. Media uses local Blob URLs. The three processing workers disallow connections. The service worker alone needs same-origin fetches for the shell. See [Pages setup](cloudflare-pages.md) before changing headers or rewriting HTML.

Deletion confirmation captures IDs, parent relationships, names, update times and import counts. The write transaction compares that snapshot again to catch cross-tab changes even when the subtree count is unchanged. A mismatch requires another review. Opening a conversation leaves the snapshot valid.

## Verification

Run a production build, tests and typecheck for each milestone. Check the actual export in a browser at desktop and phone widths. Use synthetic names only on a separate port for persistence checks. Reopen after stopping the host to verify offline rendering. Keep future parser fixtures synthetic and test Unicode round trips. Check public guide wording and platform menus again before release.
