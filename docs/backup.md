# Milestone 5 · Portable backups, storage and incremental imports

## Keeping an independent copy

Open **Backup & storage** in the sidebar or below a folder listing. The dashboard shows the estimated site storage used and remaining, chat and message counts, stored file bytes and bookmark count. The browser estimate covers this origin, including caches and indexes. The file total counts the binary content recorded by the chat health reports. These figures need not add up. Browser storage can be evicted or cleared.

Choose **Full library**, a platform, a folder or a single conversation. A scoped backup includes the ancestor path so it can be restored into an empty library. It excludes siblings outside the selection. A new backup requires at least one archived message in the selection. Empty folders and placeholders are preserved alongside saved conversations. The output is a private, **unencrypted** `.pastchats.zip` file. Anyone with the file can read its contents. Keep it and the original exports somewhere safe outside browser storage. Check that the download finished. Where available, **Write directly to disk** lets the browser stream output to a chosen file.

The download path assembles a ZIP before saving and may run out of memory on a phone. At 128 MiB of saved originals in the current selection, the dialog highlights the risk. This is an advisory threshold. It excludes messages and ZIP overhead, and a smaller download can also fail. Where supported, choose direct writing to stream the ZIP. Otherwise consider smaller scopes. Always check the saved file.

To restore, choose the backup in the same dialog. The worker validates it before offering **Restore copies**. Check the filename, scope, platforms, counts, backup date and estimated space. Expand **What’s included** to inspect paths and predicted name changes. Names are checked again when restoring, so another tab can change the final suffix. The verifier rejects a backup with no folders or chats. Older backups containing only folders or placeholders show a warning and remain restorable. Each restore creates new folders and conversations with fresh IDs under the built-in platforms. Sibling name conflicts receive a restored suffix. Repeating a restore creates additional copies. The existing library stays intact. To verify an independent backup, try it in a separate browser profile and check some old messages, attachments and bookmarks.

**SHA-256 checksums verify integrity, not authenticity.** Someone who changes the contents can recompute the checksums. A matching checksum cannot identify the creator. Only use trusted backups. The application does not sign or encrypt backups, open imported HTML or fetch links.

## Updating a WhatsApp conversation

1. Make a backup before merging. Select **Import chat** and a WhatsApp TXT or ZIP export. Choose the existing conversation under **Import into** and resolve date ambiguity.
2. Review the existing size, incoming sample, potential overlap and proposed append count. The worker compares the old ending with the new beginning. It compares original timestamp text, parsed time, sender, type, original prefix and body, in order. It uses a prefix table and reads only the part of the old transcript long enough to overlap. Differences in the final line terminator are ignored. With no exact boundary match, the dialog requires explicit confirmation even when two or more sender names match and all incoming messages are newer. Check the saved title and source filename, date ranges, and shared and unique sender counts. A filename or participant list cannot prove chat identity.
3. All occurrences stay selected for import by default. Only enable **Skip** when the displayed overlap genuinely repeats previous messages. That choice omits exactly that many leading rows. A single common reply or a run of identical messages may be legitimate. Other repetitions are retained. There is no fuzzy matching, chronological insertion or automatic removal of duplicates elsewhere in the chat.
4. **Recover** is a separate opt-in. A uniquely named incoming ZIP file can fill a named missing reference with the same kind and MIME type. Matching uses case-sensitive cleaned paths, or a unique basename for a bare filename. Ambiguous names, generic omission markers and already available files are excluded. Matching names cannot establish that two files contain the same original content. Review the source before enabling recovery.
5. **Confirm merge** appends messages in source order. The original rows and bookmark keys remain stable. The gallery keeps incoming files even when some messages are skipped. This can leave duplicate or unlinked files. Damaged entries stay identified as corrupt. The original export remains the authoritative copy.

**Health → Import history** shows recorded filenames, byte counts, dates, transcript paths where relevant, date orders and numbers added, skipped and recovered. The source record also stores the first destination sequence. Existing conversations created before Milestone 5 have no retroactive source history. PastChats preserves parsed message fields, raw headers, endings and stored binaries. It does not retain the whole original input ZIP, skipped message copies or a byte-for-byte copy of a rejected member.

## Format version 1

The backup version is independent of the IndexedDB schema. The ZIP uses stored members, so the reader can reject compression, encryption, ZIP64, multipart archives, links, overlapping entries, duplicate paths and unexpected files. All paths are generated internally.

| ZIP path | Contents |
| --- | --- |
| `manifest.json` | UTF-8 JSON with format PastChats, version 1, creation time, selected ID, parent-first folder records, chats, per-chat counts and an ordered inventory of member paths, byte lengths and SHA-256 values |
| `manifest.sha256` | Lowercase hex SHA-256 of the exact manifest bytes |
| `<chat>/assets/<start>` | JSON page of attachment and link metadata in original index order |
| `<chat>/media/<index>/<offset>` | Original bytes in chunks of at most 4 MiB, addressed by attachment index and byte offset |
| `<chat>/messages/<start>` | JSON page of original messages with ordered attachment references |
| `<chat>/bookmarks/<start>` | Sorted JSON page of saved sequence numbers |

Chat numbers and page starts are zero-based. Pages contain up to 512 records. Each media chunk and each JSON page has its own Web Crypto SHA-256 digest in the manifest. The manifest includes favorites, perspective, import provenance and conversation metadata. Saved originals include unsupported files. A missing or corrupt file with no stored bytes can only retain its status. The restored health report is recalculated. Timing and storage estimates from the originating device are not reused. Search pages are rebuilt on demand. UI theme, sidebar preferences, open dialogs, selections and active searches stay on the originating device.

The first pass checks the directory, manifest digest, schema version, parent ordering, record types and counts, asset types, preview headers, every payload digest, date ranges, participants, message sequence numbers, attachment references and bookmark bounds. A second pass reopens the file, checks the manifest still matches, verifies the payloads again and writes to one Dexie transaction. Restore checks estimated available storage before starting. The transaction rolls back on quota errors, cancellation or validation failure. Merges similarly check the target's import revision and count inside the transaction to reject stale previews.

## Resource and compatibility limits

- Starting with the v0.1.0 beta candidate, the stored-only version 1 backup reader and writer allow 2 GiB including ZIP overhead and 32,768 members including the manifest pair. Older builds can reject backups over 1 GiB or 10,000 members. Use the beta or a later compatible build to restore them. The existing 128 MiB original, 16 MiB JSON member, 8 MiB directory, 20,000 catalog records, 500,000 assets per chat and five million messages per chat limits still apply. WhatsApp inputs remain limited to 1 GiB and 10,000 entries.
- Before publishing a new chat or merge, the write transaction checks the combined conversation's backup budget. It counts actual stored originals in 4 MiB chunks, measures serialized JSON pages with the export code, includes ancestors and import history, and reserves space for headers, the inventory, every possible bookmark and minor metadata changes. It includes the previous partial page when appending. If the result exceeds capacity, the transaction rolls back. Try a separate chat for a large merge, or a smaller source for an oversized page. Nothing is trimmed to fit.
- This check covers one chat at commit time. It cannot guarantee a full folder or library fits, enough RAM or disk space, or the effect of future changes such as moving into a very deep hierarchy. Back up conversations separately when needed. Older chats already beyond the new limits cannot be split automatically. Keep all original exports and avoid further changes to an oversized library until you have a verified independent copy.
- The worker reads one payload at a time and retains catalog data, bookmark keys and per-chat attachment metadata. Restore assembles Blob parts for one original at a time. The standard download path uses browser-managed Blob parts and may need substantial temporary storage or memory. For large exports use the direct file writer on supporting browsers. Browser-managed buffers and available space vary. The entire ZIP is never read as a single ArrayBuffer.
- Progress is approximate. Cancellation is cooperative between reads, writes and batches. The final commit or file close cannot be undone once completed. A cancelled native file selection may leave an empty file. Close other tabs editing the same library during long transfers. A concurrent merge or deletion detected during export stops the backup.
- Browser storage estimates can be missing or delayed. Large transactions can block other library writes. Keep the workspace open until completion. The app needs a secure context such as HTTPS or localhost for Web Crypto and offline installation.

## Verification

Run `npm run build`, `npm test` and `npm run typecheck`. The backup tests cover overlap multiplicity, stale previews, selective attachment recovery, scoped round trips, nested folders, bookmarks, original bytes, unsupported versions, changed content repacked with valid ZIP CRCs, invalid references with recomputed checksums, truncated input, cancellation, multi-chunk files and injected quota failures.

Use the optional Playwright setup in [search.md](search.md) and run `node tests/backup-browser.mjs`. For the large-media run, generate the synthetic `large.zip` fixture as described in [zip-import.md](zip-import.md) and run `node tests/backup-browser.mjs --large`. The test uses isolated Chrome contexts and a loopback preview on port 3132. It disables networking after shell installation and uses a real browser file handle in temporary profile storage in place of the native file picker.

### Recorded large-media run

The production Chrome run used three synthetic conversations, 10,016 messages, 75 stored files and a bookmark. The stress fixture contributed 64 MiB of binary payloads. One scoped backup streamed 69,389,912 bytes through the file writer and passed verification. The full download was 69,507,436 bytes. The following times describe one run on this Windows machine, including the browser automation and UI transitions.

| Operation | Time |
| --- | ---: |
| Full export to browser download | 4.462 s |
| Verify and display preview | 3.977 s |
| Restore copies to empty profile | 5.061 s |

The fresh profile passed message-page and media hash comparisons after a reload. The restored import history, bookmark and WhatsApp folder were present. The test exercised the restore dialog at 360 px and observed no unexpected network requests. Native file picker interaction, physical phones, other engines, peak memory and archives near the format limits remain unmeasured.
