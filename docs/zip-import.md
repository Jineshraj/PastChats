# WhatsApp ZIP and media handling

## Importing a chat

Choose **Import chat** in the workspace and select a WhatsApp ZIP. Review the selected transcript, date order, destination, sample messages, file counts and estimated space. **Import chat** confirms the save. **Cancel** discards the preview or asks the worker to roll back an active save. A transaction already committed when cancellation arrives stays saved.

Open **Health** for a per-conversation report. Missing and ambiguous counts refer to message references. Original, corrupt, unsupported and unlinked counts refer to ZIP entries. Unlinked files can also be unsupported. A corrupt entry has no saved Blob. Unsupported previews retain the original bytes. Flagged previews reflect saved metadata. Earlier builds could also save browser playback errors here. It does not rescan the database for later storage damage. Keep an independent copy of the ZIP. Site data can be cleared or evicted.

## Processing and storage

- The dedicated import worker uses the core zip.js reader with a File-backed BlobReader, strict filename validation, local header comparisons, CRC checks, overlap detection and native compression streams. It uses no secondary workers or remote codec downloads. The worker build disables the optional network loader. The [deployment headers](architecture.md) restrict connections and media sources.
- The zip.js strict archive mode rejects repeated paths. PastChats uses balanced directory parsing with zero appended bytes allowed, validates offsets and sizes, and accepts only duplicate-name and unsorted-directory warnings. Different entries with identical paths remain independently downloadable by index. The preview warns about collisions. The automated ZIP case reads two distinct payloads from one repeated path.
- Omitted-media markers never match an actual file by label. On new imports, generic omitted media appears in Media and omitted voice messages appear in Audio. Temporary playback errors remain local to the current preview.
- The reader checks the ZIP directory before enumerating entries. It tries UTF-8 TXT candidates, prioritizing `_chat.txt` or `chat.txt`, then names containing WhatsApp, then other TXT files. Larger candidates win ties. The first file with a recognized timestamp supplies one conversation. Check the preview when several transcripts are present. Remaining readable files appear in the galleries. macOS metadata and directory entries are skipped.
- The transcript goes through the [same parser](whatsapp-import.md) as TXT. The importer recognizes English `(file attached)`, `<attached: …>`, omitted-media markers and common standalone WhatsApp filenames. Only standalone marker lines with plausible filenames and extensions count as named attachments. Inline references and phrases without a filename stay visible in the reader and in shared text. Original text remains in the message record. Localized markers, names without extensions and unusual formats can remain unmatched. A line identical to an export marker may still be ambiguous. Matching normalizes slashes, directional marks and Unicode, tries exact paths relative to the transcript and archive root, then case-insensitive paths and finally a unique basename for bare names. Multiple matches at the same priority remain ambiguous. Entry indexes keep duplicate files distinct.
- The worker estimates required space from file sizes, transcript bytes, message and index overhead. It checks the browser estimate before preview and again before saving. Estimates can be unavailable, delayed or approximate. A transaction failure, including quota exhaustion, rolls back all new records. The post-commit timing and space delta are optional.
- Dexie schema v3 uses `assets` for metadata and `files` for Blobs. Both use `[conversationId+index]`. A second index `[conversationId+group+index]` pages through 48 gallery entries at a time. Message rows hold attachment metadata for the virtualized timeline. Existing v2 chats remain readable. Reimporting builds a gallery as a new conversation.
- Saving extracts one entry at a time into bounded Blob parts, verifies actual size and writes the Blob before proceeding. A single Dexie transaction covers folder validation, files, metadata, messages and conversation publication. Dexie.waitFor holds it open during each extraction with a two-minute timeout. Cancellation wakes the pending wait and interrupts the stream. Later batches check the same signal. Other library operations can wait for a long write. Recursive deletion includes the file and asset ranges.

## Safety and limits

| Resource | Limit |
| --- | ---: |
| ZIP file and declared expanded total | 1 GiB each |
| Central directory | 8 MiB |
| Entries | 10,000 |
| Path length | 1,024 UTF-16 units |
| Expanded file | 128 MiB |
| Per-entry expansion ratio | 250× |
| Transcript | 32 MiB and 250,000 entries |
| Transcript search | 32 candidates and 64 MiB combined |
| Attachment references and links | 250,000 combined |

Use standard single-part stored or Deflate archives. ZIP64 directories, encrypted archives, unsafe paths, symbolic links and excessive expansion are rejected. Damaged individual entries can be flagged while the rest of the conversation is saved. CRC checks detect damage and provide no guarantee of authenticity. Keep untrusted downloads closed. Memory still depends on the parsed transcript, directory, largest active entry, browser storage buffers and decoded media. A highly compressed legitimate file may exceed the safety limits.

Images, WebP stickers, audio and video use allowlisted types and signature checks. Near-viewport previews load local Blobs. Image thumbnails are generated on demand up to 480 pixels on the long side where supported. Full-screen viewing uses the original. Thumbnail animation, codecs and video poster frames vary by browser. Scrolling media out of view can stop playback. Components revoke their Blob URLs on cleanup and downloads release theirs after a short delay. No transcoding is included.

A decoder error now affects only the current preview. Transient errors offer **Retry preview** inline or in full screen. A browser reporting an unsupported source shows a playback warning. For previously flagged media with a recognized type, the reader lazily checks the stored size, expected type and first 512 bytes against the import rules before offering retry. It checks again before making a Blob URL. A failed header check leaves the original download available without suggesting retry. Unknown formats, missing files and corrupt ZIP entries cannot be repaired by retrying. Playback never rewrites stored health counts or backup metadata.

TXT, CSV and Markdown previews render the first 32 KiB as plain text. HTML, SVG, PDF, Office files and unknown formats are download-only. Downloads use a binary media type, replace path separators, control characters and directional overrides, and append `.download` outside a short list of media, TXT and PDF extensions. Original bytes remain unchanged. A filename or extension cannot establish safety. Open only files you trust. Links are extracted as HTTP(S) text with copy controls. No URL is fetched or embedded. An omitted attachment cannot be recovered from its placeholder.

## Verification and observations

Run `npm run build`, `npm test` and `npm run typecheck`. The tests exercise real ZIP reads, multilingual Android and iOS transcript formats, filename collisions, malformed archives, unsafe paths, excessive expansion, CRC failure, storage checks and disguised HTML. The built worker test uses fake-indexeddb to inject a quota error on the second Blob write, check rollback, compare unsupported originals byte for byte, and cancel a later import during extraction.

The small synthetic fixtures are included under `tests/fixtures`. To regenerate them and the optional large archive, use Python with Pillow and local FFmpeg (set `FFMPEG` to its path if needed). These are fixture tools only. In PowerShell run the following commands.

```powershell
$env:LARGE_ZIP = "1"
python tests/fixtures/generate.py
node --experimental-strip-types scripts/measure-zip.mjs
```

### Reproducing the browser measurements

After building, run `node scripts/preview.mjs --zip-benchmark` and visit [the local fixture runner](http://127.0.0.1:3118/benchmark). It serves only the three named synthetic ZIP fixtures alongside the test page and the static export. The runner and fixtures are excluded from the exported site and ordinary preview. Each successful run creates a conversation on the separate test origin. Use **View test library** to inspect the results. The optional large ZIP must first be generated as described above.

The test page supplies a local File to the exported worker and measures read and save through the worker's saved response. It excludes fixture preparation, time waiting for the browser memory sample, human review and viewer rendering. The time shown in Health counts worker processing through commit and excludes the later measurement update. Storage change uses the browser's origin-wide estimate. Other writes, delayed accounting and estimation noise can affect this number.

The final production build, typecheck and all 27 tests passed. The repeat desktop browser run produced the following measurements.

| Synthetic export | Messages | Files saved | Attachment bytes | Import time | Storage change |
| --- | ---: | ---: | ---: | ---: | ---: |
| Family.zip | 14 | 10 | 96.4 KiB | 0.531 s | 679.5 KiB |
| large.zip | 10,000 | 64 | 64.0 MiB | 5.335 s | 64.25 MiB |

On the large ZIP, the cross-origin-isolated test page used `performance.measureUserAgentSpecificMemory()` while the worker held the parsed preview. The browser attributed 5,474,831 bytes (5.22 MiB) to the page and workers, including 4,078,552 bytes (3.89 MiB) attributed to the dedicated worker. This is a single preview snapshot. Browser peak memory, operating-system file buffers and IndexedDB buffers remain unmeasured. The memory API may be unavailable or take time to return.

A separate Node run of the large archive measured 2.154 s for parsing, matching and extraction. Sampled process RSS rose from 73.4 to 159.3 MiB and JavaScript heap from 12.7 to 20.9 MiB. This measures the extraction process only. Timings and memory vary by machine and workload.

Browser checks covered reopening the large conversation after refresh, inline JPEG and Opus controls, full-size JPEG, WebP, WebM playback, inert markup and links, and unsupported AVI and MP4 previews. Family.zip reported two missing references, one ambiguous match, one corrupt entry and three unsupported previews after decoding. That earlier build persisted the unsupported MP4 warning after refresh. Phase 7 made new playback failures temporary. Repeated cancellation at 20% of the large save left no extra conversation and the next Android import succeeded.

The regular file chooser, preview and confirmation also succeeded with Family.zip on the isolated origin. A browser download of notes.txt matched all 68 bytes of the original ZIP member. Physical phones, other browser engines and private exports were not tested.
