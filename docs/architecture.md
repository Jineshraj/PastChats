# PastChats architecture

## Static public pages and a local workspace

Next.js App Router produces static HTML for the home page, each platform overview, the guide index and each guide. Both dynamic segments use the same platform list to generate their paths. The sitemap lists only public pages. The workspace includes noindex metadata. Tree navigation uses URL fragments with fixed platform keys or random local IDs. A copied URL cannot transfer a conversation between profiles.

PastChats bundles Tailwind, Lucide and local Fontsource assets. IBM Plex Sans, IBM Plex Mono, Newsreader and the warm neutral colors follow the reference. Noto Sans Malayalam complements system Unicode and emoji fonts. The public illustration is an original local SVG. No tracking, CDN scripts, external font services, remote embeds or account workflows are used. Guide source links open only when clicked.

## Persistence and boundaries

- `src/core/library.ts` contains pure tree rules and change planning. A root is virtual. Three protected platform folders are seeded by Dexie on first creation. Moves stay within a platform. Duplicate sibling folder checks use NFC and lowercasing without rewriting original display names.
- `src/db/library.ts` owns PastChatsDB. Version 2 adds messages keyed by conversation ID and sequence to the existing folder and conversation tables. Recursive deletion checks the subtree count and removes associated messages in the same transaction.
- `src/features/library` subscribes to metadata with Dexie live queries. Message text stays in a separate table. The [WhatsApp importer and timeline](whatsapp-import.md) use an isolated worker and paged reads respectively.
- Local storage holds only the display theme, sidebar width and collapse preference. IndexedDB holds library records. Browser profiles, domains and ports have separate data. Clearing site data, browser eviction or private browsing can remove entries. No application-level encryption or permanent retention is promised.
- Version 3 adds separate asset metadata and original Blob tables keyed by conversation and entry index. A compound gallery index avoids reading binary data during navigation. Recursive deletion covers both tables. See [ZIP and media handling](zip-import.md) for the transaction boundary and resource limits.
- Version 4 adds one bookmark key per saved message and compact search pages for immutable transcripts. New imports commit those pages with messages. Existing conversations populate them on demand. Deleting an archive removes both stores' associated records in the same transaction. A separate worker builds a bounded in-memory trigram index. Only paged result snippets and visible timeline rows need full message reads. See [search, bookmarks and sharing](search.md).
- The workspace keeps search terms, results, selection and sharing preferences in memory. Only explicit actions send selected plain text to the clipboard or operating system share picker.
- Milestone 5 uses the existing Dexie stores. An optional import history on each conversation records append boundaries, overlap choices and source metadata. Merges keep old sequence numbers stable, invalidate the affected search pages and refresh the viewer and search worker. [Portable backups](backup.md) have an independent format version. Restore creates new IDs and rebuilds derived search pages on demand.

## Offline and deployment

The post-build script generates a versioned service worker from a fixed allowlist of application assets and the exported workspace HTML. It never caches arbitrary requests or user files. It is scoped to `/app/`. Installation happens after a successful online visit. Updates wait for existing clients to close. Public pages are outside this offline scope.

The production export includes a Content Security Policy meta tag before application scripts. The loopback preview also sets the following workspace header. Mirror it at the static host for the **HTML document only**. Serve `/app/import-worker.js`, `/app/search-worker.js` and `/app/backup-worker.js` with `default-src 'none'` and allow `connect-src 'self'` for `/app/sw.js` so the latter can cache the build. Next.js emits inline bootstrap code during export. The preview server is a development utility only.

```text
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'none'; worker-src 'self'; img-src 'self' blob:; media-src blob:; frame-src 'none'
```

## Verification

Run a production build, tests and typecheck for each milestone. Check the actual export in a browser at desktop and phone widths. Use synthetic names only on a separate port for persistence checks. Reopen after stopping the host to verify offline rendering. Keep future parser fixtures synthetic and test Unicode round trips. Check public guide wording and platform menus again before release.
