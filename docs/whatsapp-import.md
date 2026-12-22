# WhatsApp TXT imports

## The path from a file to a conversation

1. **Import chat** sends the selected File to a dedicated worker. A fatal UTF-8 decoder reads 512 KiB slices. The worker holds the parsed rows in memory while the dialog receives counts, participant names, warnings and up to three short samples.
2. The parser recognizes Android dash headers and bracketed iOS headers. It tries numeric day-first, month-first and four-digit year-first dates across the file. It chooses the order with the most valid timestamps. A tie requires the user to select an order. Changing the order reprocesses the original file. A preview with no valid timestamps cannot be saved.
3. Entries retain the source prefix, original timestamp, text, line ending, first line number and sequence. Joining each prefix, text and ending reconstructs the decoded source. Sender matching strips directional marks only from the interpreted name. The viewer uses plain React text nodes with automatic paragraph direction. It does not follow embedded URLs or interpret markup.
4. **Import chat** in the preview saves a new conversation under the selected WhatsApp folder. Dexie validates the destination and writes batches of 1,000 in one transaction. Before confirmation, closing the preview terminates its worker without database writes. During saving, cancellation aborts the transaction. A completed commit wins a race with a late cancellation. Save failures roll back the transaction.
5. PastChatsDB version 2 adds a messages table with compound primary key `[conversationId+sequence]`. Existing records stay intact. Metadata includes participants, counts, the chosen date order, range and warnings. Message bodies and preview samples are excluded from library metadata. Deleting a conversation or its parent folders also deletes the corresponding message ranges.
6. TanStack Virtual measures visible bubbles and overscan rows. The timeline fetches only intersecting 128-row pages from IndexedDB. First and Last jump to the respective ends. **My Perspective** stores the selected name per conversation. The neutral view shows all senders on the left. Switching perspective changes presentation only.

## Assumptions and limits

- Standalone TXT and ZIP transcript parsing both stop at 32 MiB and 250,000 messages per input. These are safety limits. A rejected preview leaves existing records in place. Keep the original and choose a smaller export.

- The transcript must be UTF-8 TXT. [ZIP imports](zip-import.md) use this same parser. New standalone TXT imports index links and mark recognized attachment references as missing. A second import creates another conversation by default. Choose an existing conversation to [review a merge](backup.md).
- Numeric dates support slash, dot or hyphen separators. Clocks support 24-hour time, AM/PM and optional seconds. Two-digit years map to 2000–2099. The parser accepts ASCII, Arabic-Indic, Eastern Arabic-Indic, Devanagari and Malayalam digits. Localized month names and non-English AM/PM markers may be unrecognized.
- Timestamps are treated as wall-clock times. UTC component arithmetic avoids browser timezone shifts and does not imply the phone was in UTC. No timezone is inferred. Original order is retained even when timestamps go backwards.
- The parser uses the first colon followed by whitespace or end of line as the sender separator. Timestamped lines without a sender are treated as system notifications. Colons in names or notifications, identical display names, and pasted transcript headers inside messages can cause misclassification. Raw content remains recoverable.
- Lines without headers extend the preceding entry, including blank lines. The preview reports the number of continuation lines. Unattached text and malformed date-like headers become visible unrecognized rows. Counts include these rows and system messages. Only valid times contribute to the date range.
- File reads are chunked, but memory during preview still grows with the number and length of messages. Long messages and low-memory mobile devices can reduce practical limits. Browser storage can be evicted or cleared. Keep independent copies of the original files.

## Verification

Run `npm run build`, `npm test` and `npm run typecheck`. The tests cover exact reconstruction, UTF-8 and CRLF chunk boundaries, notifications, multilingual content, invalid data, date overrides, calendar validation and 10k, 50k and 100k generated messages. Timings cover parsing only. To write the large synthetic TXT fixtures in PowerShell, set `$env:WRITE_FIXTURES = "1"` before running the performance tests. Generated files are ignored by Git.

For a browser check, use a separate loopback port and the static preview. Check that the ambiguous fixture blocks submission until an order is selected. Check that invalid.txt cannot be saved, malformed.txt retains three marked rows and cancelling a large save leaves the library unchanged. Import each generated file and use Last to verify its final sequence. Reload the 100k conversation. Check a first offline import by stopping the preview after the initial workspace visit, reloading, then selecting ios.txt.

The import worker is bundled by esbuild as a standalone script under `/app/` so its dependencies can load offline. This is a build-only dependency. The production document blocks network connections through CSP. The preview applies a separate restrictive policy to the import worker. The service worker only caches a generated list of application resources. The tests check for external scripts, common network calls in the built importer and unintended cache responses. They do not substitute for a full security audit.

### Milestone 2 results

Production export, TypeScript and all 18 Node tests passed on Windows with Node 22.15. The final parser run measured the following synthetic UTF-8 files. These are observations from this machine, not device limits or end-to-end import times.

| Messages | Bytes | Parser time | Browser check |
| ---: | ---: | ---: | --- |
| 10,000 | 563,894 | 235 ms | First and last rows rendered |
| 50,000 | 2,863,894 | 922 ms | First and last rows rendered |
| 100,000 | 5,738,895 | 1,923 ms | First and last rows rendered, reload passed |

The desktop browser checks used local synthetic files on separate loopback origins. A cancelled 100k save left no conversation in the library. A manual date override changed the displayed range and enabled confirmation. The Android fixture retained Malayalam, emojis and the selected perspective after refresh. The malformed fixture displayed all three flagged entries. With the host stopped, the final bundle imported the iOS fixture into a nested folder and then 100k messages into its platform folder. At the end of that large archive 16 message articles were mounted. The iOS conversation also rendered at a 390-pixel viewport. Physical phones and other browser engines were not tested.
