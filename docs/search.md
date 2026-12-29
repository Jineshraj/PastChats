# Milestone 4 · Finding and sharing messages

## Using the workspace

Open **Search all archives** from the sidebar or press Ctrl+K or Cmd+K. The magnifying glass in the header starts in the current conversation or folder. The scope selector includes nested folders and imported chats. A folder includes its descendants. Plain searches in a folder or across the library also match descendant chat and folder names, including empty conversations. The **Chats and folders** section shows full paths. Message-specific filters hide name matches. Enter a complete sender name to see a **Messages from** shortcut. Selecting it applies that exact sender and clears the typed query.

Enter a literal substring or open **Filters**. Sender, inclusive start and end dates, message type, text and **Bookmarks only** combine. The **Text** filter includes nonempty attachment captions. A captioned photo can also match **Images**. Date filters use the exported clock for WhatsApp and Telegram, UTC for Messenger and the device timezone for Instagram. Entries without a valid timestamp are retained and searchable under **Unrecognized**, and excluded from date ranges.

Results follow library conversation order and then original transcript order. Choose a result to see the original context. The arrows move one matching message at a time, wrap and cross conversation boundaries when appropriate. Tap the query in the strip or use Back to return to the same results, including the selected hit, page, filters and scroll position. Open actions, gallery views and temporary reader modes dismiss first. This search state lasts within the current workspace session. Closing search or reloading clears it. **Jump to date** opens the browser's date picker and finds the earliest timestamp on or after that day, even if transcript dates go backwards.

Open **Message actions** (•••) to bookmark, copy, share or select one message. You can also bookmark a search result. **Bookmarks** opens a filterable list. Conversation favorites remain separate. After selecting one message, use the squares to add more anywhere in the same conversation, including offscreen rows. **Copy** uses transcript order. **Share** previews the actual text and offers sender and timestamp checkboxes, initially off. Selection belongs to the current timeline and clears when leaving it.

## Search and privacy

- Version 4 adds IndexedDB stores keyed by `[conversationId, sequence]` for bookmarks and `[conversationId, start]` for search pages. Each page contains up to 2,048 rows of normalized text, timestamp, sender and type flags. It contains no file bytes. The normalized text consumes additional space and has the same sensitivity as the messages. The original records remain unchanged. Browser storage can be cleared or evicted. Keep independent copies of exports.
- The importer includes page storage in its space estimate and atomic save transaction. Older archives can be searched without reimport. Their first search reads the original rows and attempts to save each derived page separately, after checking the conversation still exists. When that write fails the current search continues in memory. Pages over one million text and sender UTF-16 units skip persistence. The caption-aware index marks new records with `captions: true`. Older pages are rebuilt from the saved messages the next time they are searched. No IndexedDB schema upgrade or new import is necessary.
- The worker reads those compact records, folds the query with NFC normalization and lowercasing, and builds a trigram index. Each bucket flags candidate blocks of 64 messages. Exact substring checks eliminate collisions. A query shorter than three UTF-16 units checks every candidate row. Sender, date, message type and saved keys further restrict hits. Unmatched older requests stop at page boundaries. The worker retains up to 96 recent pages or 16 million text and sender units, whichever limit is reached first.
- The worker returns ordered sequence numbers per conversation. The UI fetches 24 result records at a time and scrolls the existing virtual timeline by sequence. It refines the target position after measured rows arrive. The first matching text appears in each snippet. The viewer maps matches to the original graphemes and marks up to 200 occurrences per matching message.
- Search terms never enter the URL, local storage, service worker cache or a server request. The production workspace blocks network connections and the search worker has no network dependency. All workspace workers are cached for offline use after installation. Closing the search clears the active request and results. The in-memory page cache is discarded after merges, changes to the set of conversations or when the workspace unloads.
- The confirmation click calls native sharing directly with only `{text}`. If unsupported or rejected, Share tries to copy the preview. An `AbortError` leaves the clipboard alone, even when a browser uses that error for a missing share target. Use **Copy** explicitly in that case. A blocked clipboard write opens or retains the preview, selects the text and offers **Select all** for manual copying. The operating system, clipboard and chosen recipient can retain or forward shared content.

## Limits

Search covers message bodies, captions and raw attachment markers. It does not inspect file contents, transcribe audio, interpret regular expressions, stem words or remove accents. Case matching uses Unicode lowercasing without locale-specific rules. Matching emoji variants may require the same joiners and modifiers. Sender filters use exact exported names. Link detection covers HTTP and HTTPS. A text message containing a link can match both filters. Attachment types depend on import metadata, including missing files. Pre-gallery imports may classify an attachment marker as text.

The optional sender and timestamp settings control parsed headers only. Message bodies and unrecognized entries may themselves contain identifying details, filenames, links or dates. Review the preview. Native picker and clipboard behavior depend on the browser, secure context and permissions. A receiving app may impose its own length limits.

## Reproducing verification

Run `npm run build`, `npm test` and `npm run typecheck`. The tests include a simulated v3 database upgrade, recursive removal, Unicode highlighting, filter intersections, a 105,000-row full-scan comparison and share cancellation.

The optional browser test uses installed Chrome and an isolated temporary profile. From the repository root, install its driver into the ignored cache and run the test.

```sh
npm install --prefix .cache/browser-check --ignore-scripts --no-audit --no-fund --no-save playwright-core@1.56.1
node tests/search-browser.mjs
```

The runner starts the static preview on loopback port 3129, imports synthetic TXT and ZIP samples, generates a large transcript in memory, exercises the real search worker, checks the URLs and methods of browser requests, and reloads with networking disabled. It uses the browser clipboard and substitutes a test receiver for the native share picker.

## Recorded results

The final production run in headless Chrome 158 on Windows used a new 105,000-message import. Timings include input, the 120 ms debounce, worker processing, result count and the first visible result.

| Query | Matches | Elapsed |
| --- | ---: | ---: |
| `105000` with a cold worker | 1 | 564 ms |
| `message` | 105,000 | 215 ms |
| 🌻 | 105,000 | 227 ms |
| `message 99999` | 1 | 187 ms |

These numbers describe one run with short synthetic messages and existing compact pages. Older archives without pages, longer messages, larger libraries and slower devices can take longer. The [implementation history](../IMPLEMENTATION-HISTORY.md) records the initial delay and optimization.

Desktop, 360 px and 320 px touch layouts, dark mode, service worker reload offline, bookmark persistence, cross-chat navigation and clipboard fallback passed. No unexpected requests were observed. Mobile tests used Chrome emulation. Physical phones, other browser engines and delivery to a real sharing destination remain unverified.
