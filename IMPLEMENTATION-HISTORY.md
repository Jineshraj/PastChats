# PastChats implementation history and troubleshooting guide

**Milestones 1–3 · From the original HTML prototype to local WhatsApp media archives**

> **Milestone 3 follow-up.** The original verification runs below document the failures as they happened. The [follow-up checks](#milestone-3-follow-up) resolved the picker and download verification gaps and caught a separate issue with duplicate ZIP paths.

The hardest bugs appeared when two parts of PastChats worked separately. The workspace could reopen offline while a first import still failed. The ZIP reader could stop while the database was still waiting. A browser could display a working library while the server that supplied the new build was unreachable. This guide follows those failures from the first symptom through the tests that confirmed the fix.

## How to use this guide

- [Milestone 1 — Static site and library](#milestone-1) covers setup, the prototype, folder safety, local persistence and the mobile layout.
- [Milestone 2 — WhatsApp TXT](#milestone-2) covers transcript interpretation, Unicode, large conversations and two separate offline failures.
- [Milestone 3 — ZIP and media](#milestone-3) covers ZIP safety, matching, playback, storage, cancellation, testing obstacles and deployment.
- [Reproduction and regression checks](#regression-checks) gives commands and browser procedures with expected results.
- [Remaining limits](#remaining-limits) lists unresolved checks and product boundaries.

**Evidence.** This account uses the original milestone progress reports, command failures, browser observations, checked-in test cases and current source. The headings distinguish **observed failures** during development, **fixture cases** deliberately constructed to expose problems, and **design decisions** that prevent predictable failures. A successful safeguard test does not imply that a real user lost data. All chat examples and benchmark archives below are synthetic.

| If you see this symptom | Start here |
| --- | --- |
| npm cannot resolve the registry or PowerShell rejects a command | [Initial setup](#setup) or [ZIP tooling](#zip-tooling) |
| The current folder disappears off the right side of the screen | [Mobile breadcrumbs](#breadcrumbs) |
| A folder seems missing after changing the preview URL | [Library identity and storage](#library-identity) |
| A date is ambiguous or a message seems to span several lines | [Date order](#date-order) and [message boundaries](#boundaries) |
| The workspace fails to reopen with the host stopped | [Offline installation](#offline-shell) |
| The workspace reopens, but the first offline import fails | [Offline importer](#offline-importer) |
| Two ZIP folders contain the same filename | [Attachment matching](#matching) |
| A file is missing, corrupt, unlinked or unsupported | [Health report](#health) |
| Cancel stays pending or the next import cannot start | [Cancellation investigation](#cancellation) |
| The public page advertises ZIP while the workspace still says TXT | [Stale preview](#stale-preview) |

## What changed at each milestone

| Milestone | What became real | Persistent data added | Recorded checks at completion |
| --- | --- | --- | --- |
| 1 | Static public pages, private workspace, folders and empty conversation entries | Dexie v1 folders and conversations | 9 tests, build, typecheck, desktop, phone-width and offline reload checks |
| 2 | WhatsApp TXT preview, confirmed save and virtualized reading | v2 message rows, conversation summary and perspective | 18 tests, build, typecheck, browser imports through 100,000 messages, cold offline importer check |
| 3 | WhatsApp ZIP import, attachment viewing, galleries and health reports | v3 asset metadata and original file Blobs | 25 tests, build, typecheck, browser media, reload and cancellation checks |

Test counts are cumulative. The original reference remains [the supplied HTML file](folio_private_chat_archive_manager.html). Current setup instructions are in the [README](README.md). The [architecture notes](docs/architecture.md) describe the resulting system.

<a id="milestone-1"></a>
## Milestone 1

### 1.1 Starting with a prototype that appeared more capable than it was

**Design decision.** The project started with the HTML prototype. Its controls, example conversations, media interactions and displayed hashes could make an interface demonstration look like a working archive. A visually convincing “import complete” state would tell us nothing about whether a selected file had been read, whether messages survived reload, or whether bytes were preserved correctly.

We kept the original file outside the application and rebuilt its visual language in reusable components. The PastChats name, warm neutral surfaces, Newsreader headings, IBM Plex Sans interface text, IBM Plex Mono details, sidebar and breadcrumbs carried the design into the application. Locally packaged fonts, including Noto Sans Malayalam, let those choices work without a remote font service.

Milestone 1 deliberately supported empty conversation entries. Creating one exercised the real library. A user could rename, move, favorite, open and delete it. Parsing began in Milestone 2 and actual media access in Milestone 3. This separation gave each milestone an observable success condition.

**Verification.** [The export test](tests/export.test.mjs) calculates the SHA-256 of the supplied HTML and compares it to the recorded original value.

```text
41819bbdb3b13732f20961885ea7c5d3ff16970d3012fbefc5a9b1731899de63
```

This checksum detects changes to the reference file. It says nothing about the authenticity of an imported conversation. If the check fails, inspect the file and line endings before considering any update to the expected value.

<a id="setup"></a>
### 1.2 npm could not resolve the package registry

**Observed failure.** Early in setup, querying the Next.js version produced `ENOTFOUND` from `getaddrinfo` for the npm registry. This happened before the application could be compiled. Changing TypeScript or the Next.js configuration would not have resolved the lookup.

**Investigation and fix.** We checked what was available locally and retried the registry query with network access available to the setup command. The retry returned Next.js 16.5.3. The installation completed, the expected packages and local font files were present, and the project subsequently built and typechecked. The failed lookup alone cannot distinguish a transient DNS outage from a restriction on the command's network access.

**If it recurs on Windows**, start in the directory containing [package.json](package.json). Use the lockfile for an existing checkout. The registry query below is a separate connectivity diagnostic and may return a newer version today.

```powershell
node --version
npm.cmd --version
npm.cmd config get registry
npm.cmd view next version --fetch-retries=1
npm.cmd ci
```

Installing dependencies is a development operation. The browser workspace has no need to contact npm. Do not relax the workspace's content security policy to solve an installation problem.

### 1.3 Making public pages discoverable without publishing the archive

**Design decision.** The home page needed platform-specific content that search engines could read. A user also needed to browse private folders and open arbitrary conversations created long after the site was built. Generating a public route per conversation would make those requirements conflict.

We split the application at the route level.

| Surface | Implementation | Check |
| --- | --- | --- |
| Home, platform pages and guides | Next.js App Router with static export and trailing slashes | Eight public routes have distinct titles, descriptions, canonical paths and sitemap entries |
| Workspace | A static shell at `/app/` with a client-side library | Workspace metadata contains `noindex` and the sitemap omits it |
| Library navigation | URL fragments hold a platform key or a local ID | Browser Back changes the selected item without putting folder names or message text in the URL |

The eight public routes are the home page, guide index, three platform overviews and three guides. The workspace loads the matching records from the current browser. A copied archive URL cannot deliver the underlying conversation to another profile. The fragment can still be visible in browser history. The privacy boundary comes from local storage and local processing. Search-engine directives only control indexing.

**Deployment detail.** [Next configuration](next.config.ts) generates a static export. The host serves the contents of `out/` at the domain root. Before a public build, set `SITE_URL` to the intended HTTPS origin. Local metadata otherwise uses the development origin. A test that checks a canonical path can pass even if the chosen production domain is wrong.

<a id="library-identity"></a>
### 1.4 Keeping the library stable across renames, moves, reloads and different origins

**Design decision.** Consider a conversation named “Family” inside a folder also named “Family”. If a name or path were its identity, renaming the folder could invalidate the conversation's location, favorite and recent entry. Two conversations with the same label could overwrite each other.

[Library rules](src/core/library.ts) assign stable IDs to new entries. Each item carries its parent ID and platform. A move changes the parent while preserving the item ID. A rename changes the label. Favorites and last-opened time are properties of the conversation itself. The sidebar and main view subscribe to the same Dexie-backed metadata through [the library database](src/db/library.ts). The active ID follows the URL fragment through the browser's `hashchange` event.

We separated three kinds of state.

| Storage | Belongs there | What a failure means |
| --- | --- | --- |
| IndexedDB, database `PastChatsDB` | Folder tree, conversations, later messages and files | If storage cannot open, the workspace reports a library error |
| Local storage, key `pastchats-ui` | Theme, sidebar width and collapsed state | Preferences can fall back to defaults or last only for the session |
| Service worker cache | The static workspace and its application resources | The UI may fail offline even when the archive still exists in IndexedDB |

**A recurring source of confusion.** The hostname, protocol, port and browser profile matter. A test archive created on `127.0.0.1:3102` will not appear in the library on `127.0.0.1:3000`. Even `localhost` and `127.0.0.1` are different hostnames. We deliberately used separate test origins to keep fixtures out of the regular library.

**Recovery rule.** Check the original URL and profile before investigating missing data. Never begin by clearing site data. That can erase the only browser copy of an archive. Clearing site data, eviction, private browsing and profile deletion remain risks even after many successful refreshes. Keep independent original exports.

### 1.5 Preventing impossible folder trees and accidental oversized deletions

**Fixture cases.** An unrestricted Move menu could allow a folder to be moved into its own child. Following the parent chain would then loop. A stale delete confirmation could also cover fewer items than the eventual deletion.

We centralized these decisions in `planChange`, `subtree`, `destinations` and `pathTo`. The same rules support the interface and validation at write time.

1. A fresh database seeds WhatsApp, Telegram and Messenger. The library root is virtual. Platform roots cannot be renamed, moved or deleted through ordinary actions.
2. The destination list excludes conversation rows, the current parent, other platforms, the moving item and every descendant. The change planner repeats validation before accepting a move.
3. Breadcrumb construction checks for a repeated item instead of traversing a circular chain forever.
4. Deletion computes the affected set and compares its size with the number confirmed in the dialog. If it differs, the user must review the contents again. The database applies the change in a single transaction.
5. As new tables appeared in Milestones 2 and 3, deletion grew to remove message, asset and file ranges belonging to the removed conversations. An orphaned Blob would otherwise continue occupying storage after its conversation disappeared.

**Exact regression case.** A folder containing one child folder and one chat has three entries including itself. A confirmation for one entry is rejected. A confirmation for three returns those three IDs. [Library tests](tests/library.test.mjs) also reject moves to the folder itself, its descendant, a conversation, another platform, the virtual root or a nonexistent parent.

**Limit.** The count check catches a changed size. A different subtree with exactly the same number of items can pass this particular check. The test validates the planner's returned IDs and count handling. It does not simulate every multi-tab race.

### 1.6 Comparing names without damaging multilingual text

**Fixture case.** Two strings can look like “Café” while one stores an accented character and the other stores a letter followed by a combining mark. A raw equality check could accept both names in the same folder. Lowercasing every stored label would change what users typed.

We trim outer whitespace, reject an empty name, and use NFC normalization plus lowercasing for the sibling-folder comparison. The displayed name retains the user's case and spelling after trimming. The same folder name can occur under a different parent. Conversations have their own identities and can share a name.

[The tested nested path](tests/library.test.mjs) includes `കുടുംബം 👨‍👩‍👧‍👦`, `旅行` and `ഓർമ്മകൾ 🌻 مرحبا`. The test also checks a Malayalam rename and a decomposed accent collision. The later browser check verified a renamed label, emoji, favorite and folder move after the host was stopped and the workspace reloaded.

<a id="breadcrumbs"></a>
### 1.7 The current location disappeared on narrow screens

**Observed failure.** During the Milestone 1 phone-width check, a long breadcrumb path obscured the current folder or conversation. The tree and selected ID were correct. The visible area of the breadcrumb strip showed the earlier part of the path.

**Why a scroll bar alone was insufficient.** A horizontal strip can scroll and still start at its left edge. Adding a deeper folder, renaming the current item or changing the available width can put the most useful label outside the visible area.

**Fix.** [Workspace styles](src/app/app/workspace.css) allow horizontal scrolling, keep the labels on one line and cap the width of an individual breadcrumb button at 40% of the viewport on mobile. [Workspace logic](src/features/library/Workspace.tsx) keeps a reference to the navigation element, moves the viewport to the end with `scrollLeft = scrollWidth`, and repeats the adjustment with a `ResizeObserver`. It also reruns when the library becomes available, the active ID changes or the current label changes. Cleanup disconnects the observer.

**Verification.** We repeated the production build, typecheck and nine tests and revisited mobile navigation. For a visual regression check, create a deep path with long mixed-script labels, open the last item, rename it, then narrow and widen the window. The current end of the path should remain visible and ancestors should still be reachable by scrolling.

### 1.8 The local preview timed out despite a successful static build

**Observed failure.** The first browser attempt on the separate test port timed out. A direct request to the loopback address also failed. The diagnostic process check did not find a running Node process in that context. The build and nine tests had already passed.

**Fix and verification.** We ran the preview in a session that stayed available to the browser and used a separate reachable port for the workspace checks. We verified the public page, performed actual library mutations, then intentionally stopped the host and reloaded the workspace. The latter was the offline test. Simply seeing the startup message in a terminal had not established that the browser could reach the server.

A similar symptom returned in Milestone 3 with an extra complication. By then, an older cached workspace could make a stopped server look healthy. See [the stale preview investigation](#stale-preview).

<a id="milestone-2"></a>
## Milestone 2

### 2.1 Android and iPhone exports used different message boundaries

**Fixture case.** A parser that splits every line at a dash misses bracketed iPhone messages. A parser that splits every colon would mistake the clock and “5:30” in a message for sender separators. System notifications sometimes have a valid timestamp and no sender at all.

These lines come from [android.txt](tests/fixtures/android.txt) and [ios.txt](tests/fixtures/ios.txt). The first example contains a narrow space before the period marker.

```text
18/06/2025, 9:16 am - മീര: നമസ്കാരം 🌻
ഇന്ന് വൈകുന്നേരം കാണാമോ?
19/06/2025, 12:01 pm - Alex: Meet at 5:30?
[12/30/24, 23:59:01] Lee: Yes!
See you there 🌙
[12/31/24, 00:01:00] Jamie changed the group name
```

**Fix.** [The WhatsApp parser](src/core/parsers/whatsapp.ts) first asks whether a line looks like a date-bearing header. It then tries bracketed and dash-separated forms, validates the timestamp, and only then looks for the sender separator in the remaining text. It accepts a colon followed by a space, tab or end of line. Valid timestamps without recognized authorship become system entries.

The parser interprets the opening Malayalam message and its second line as one entry. It preserves the colon within Alex's message and treats the change of group name as a system event. In the full Android fixture there are six entries, two participants and one system entry. The iPhone fixture also includes an Arabic sender and an invisible direction mark.

**Limit.** A pasted transcript inside a chat can resemble a real new header. Colons in names or notification text can confuse the authorship rule. Identical display names cannot establish separate identities. We retain the source text so an incorrect interpretation can be investigated.

<a id="date-order"></a>
### 2.2 Both date orders could be valid, with different results

**Fixture case.** [ambiguous.txt](tests/fixtures/ambiguous.txt) contains two dates where both leading numbers are at most twelve. Either reading produces legitimate calendar dates. Choosing the browser's locale could silently move messages into the wrong month.

| Source text | Day first | Month first |
| --- | --- | --- |
| `03/04/2025, 12:00:03 AM` | 3 April 2025 at 00:00:03 | 4 March 2025 at 00:00:03 |
| `04/05/2025, 01:00:00 PM` | 4 May 2025 at 13:00:00 | 5 April 2025 at 13:00:00 |

**Fix.** For each recognized timestamp the parser attempts day/month/year, month/day/year and four-digit year/month/day. Each valid interpretation earns a vote. A date such as `18/06/2025` resolves a day-first interpretation because there is no month 18. Counting across the file lets later lines resolve an ambiguous opening.

The leading order determines the provisional preview. When the best valid scores tie, `needsChoice` blocks confirmation. A manual override reparses the original file and refreshes the range, warnings and samples. If no valid time exists, the save stays disabled. The database save path also rejects an unresolved order or a missing valid start time.

**Verification.** The automated checks compare the expected dates under both overrides. In the browser, a manual choice changed the displayed range and enabled confirmation. The preview gives the user a chance to catch a technically valid but implausible range before writing.

**Limit.** A majority vote can still choose the wrong interpretation for a file with mixed formats. One order applies to the whole import. Two-digit years map to 2000–2099.

### 2.3 Impossible dates, noon, midnight and timezone shifts

**Fixture cases.** JavaScript date construction can normalize an impossible date into a later month. A phone export often lacks timezone metadata. Treating the recorded time as an instant in the reader's timezone could shift a midnight message onto another day.

The parser applies these checks in sequence.

1. It converts supported digits and strips directional controls in the parsing copy. It accepts ASCII, Arabic-Indic, Eastern Arabic-Indic, Devanagari and Malayalam digits.
2. It checks the clock range. A period marker requires hours 1–12. Without a marker it accepts 0–23. Minutes and seconds must be at most 59.
3. For a 12-hour clock, the hour modulo 12 maps midnight to zero. A PM marker adds 12. Thus 12:01 PM stays 12:01 and 12:00 AM becomes 00:00.
4. It constructs a UTC component value and compares the resulting year, month and day with the input components. A normalized 31 April fails that comparison. The leap day 29 February 2024 passes.
5. It uses matching UTC display rules to show wall-clock components consistently. This arithmetic makes no claim that the sender was in UTC. Original timestamp text is retained separately.

Entries stay in export order even if time runs backwards. A warning records the reversal. The date range uses the minimum and maximum valid timestamps. Day separators follow the valid dates encountered in sequence. Names of months and many localized period markers remain outside the supported grammar.

<a id="boundaries"></a>
### 2.4 Preserving malformed entries and multiline messages at the same time

**Fixture case.** Treating every unrecognized line as a new message would split ordinary paragraphs. Appending every unrecognized line to the preceding message would hide broken headers. Dropping them would make reconstruction impossible.

[malformed.txt](tests/fixtures/malformed.txt) demonstrates the distinction.

| Source line | What the parser encounters | Saved interpretation |
| ---: | --- | --- |
| 1 | `Transcript starts here` before the first timestamp | Visible unknown entry with line number 1 |
| 2 | Valid 30 April timestamp | Ordinary message |
| 3 | 31 April | Visible unknown entry with line number 3 |
| 4 | Bracketed date with an invalid clock | Visible unknown entry with line number 4 |
| 5 | Valid 1 May timestamp | Ordinary message |
| 6 | `No timestamp, keep me` | Continuation of line 5 with its line break preserved |

The header function distinguishes an ordinary line without a header from a malformed header-shaped line. The former can continue the preceding entry. The latter starts a separate unknown row. If a syntactically recognized header later fails calendar validation, its prefix is put back into its text so the source remains recoverable.

**How we checked for loss.** The parser stores the original prefix, body, ending, first line, original timestamp and sequence. [Parser tests](tests/whatsapp.test.mjs) reconstruct the decoded transcript with this expression and compare it with the supplied text.

```js
rows.map(row => row.prefix + row.text + row.ending).join("")
```

This catches subtle edits to leading spaces, blank lines, punctuation, directional marks and the last newline that a message-count assertion would miss. The malformed example displayed three flagged entries in the browser. [invalid.txt](tests/fixtures/invalid.txt) produced no valid start time, so it could not create a misleading empty conversation.

### 2.5 A chunk can end halfway through an emoji or a Windows newline

**Fixture case.** Files are read in 512 KiB slices. A UTF-8 emoji can occupy four bytes. If one slice contains only the first byte, independently decoding that slice could produce a replacement character or fail. Windows CRLF also consists of two pieces. Counting a trailing CR and the next slice's LF separately can introduce a phantom blank line.

**Fix.** `readLines` reuses one streaming UTF-8 decoder across slices. The decoder retains incomplete bytes. A separate text tail holds incomplete lines. If the last character of a non-final slice is a carriage return, the line reader waits for the next slice before deciding whether it belongs to CRLF. The parser also accepts standalone CR and LF. Invalid UTF-8 is rejected through fatal decoding, and NUL-containing data is rejected as binary or unsupported text.

**Verification.** The regression test pads an ASCII line to 524,287 bytes, then appends either 🌼 or CRLF. The first slice ends exactly one byte into that addition. Both versions must reconstruct exactly. A separate test includes a byte order mark and direction controls. Valid multilingual content survives without normalizing the message body.

### 2.6 Preventing a preview, failed save or cancellation from publishing partial data

**Design decision and browser check.** A preview can be abandoned, the user can select a different date order, or the destination folder can disappear while the preview is open. Publishing a conversation at file-selection time would leave empty or incomplete records after those actions.

[ImportDialog](src/features/import/ImportDialog.tsx) and [the dedicated worker](src/workers/import.worker.ts) use two phases.

| Phase | Work performed | What persists |
| --- | --- | --- |
| Read | Parse on the worker, collect participants, warnings and date range, send up to three short samples | The preview and parsed rows remain transient |
| Review | Change the conversation name, WhatsApp destination or date order | No archive write. A new read replaces the old worker when needed |
| Save | Recheck the destination in a Dexie transaction and add rows in batches of 1,000 | The conversation and rows become visible together when the transaction commits |
| Cancel or fail | Terminate an unconfirmed preview, or interrupt an active save and let the transaction roll back | Previous committed conversations remain intact |

The dialog ignores messages from a superseded worker. This avoids an older result overwriting a newer file choice. The worker retains the full parsed array while the dialog holds only preview information. Batch size controls how many rows are written per call. It does not turn the import into a series of independently committed partial saves.

**Verification.** Cancelling a separate 100,000-message browser save left no partial conversation in the library. The ZIP implementation later introduced a new wait inside this transaction and required a separate [cancellation fix](#cancellation). A cancellation received after a successful commit cannot undo that commit.

### 2.7 Reading 100,000 messages without rendering 100,000 bubbles

**Performance challenge.** Moving the parser into a worker addressed CPU work during import. It did not address the cost of loading every message into React or mounting thousands of variable-height elements while scrolling.

We separated the problem into three parts.

- **Storage.** Version 2 added a message table keyed by `[conversationId+sequence]`. A folder listing can read conversation metadata without loading message bodies. Sequence preserves file order even when timestamps repeat.
- **Reads.** [Timeline](src/features/viewer/Timeline.tsx) converts the visible and nearby virtual row indexes into aligned 128-row page boundaries. It queries just that range. A cleanup flag prevents a delayed read for an older range from replacing the current view. An incomplete range triggers a visible retry path.
- **Rendering.** TanStack Virtual estimates row height, measures actual rendered elements and keeps a small additional margin of rows. The layout reserves the total scroll height without mounting every message. First and Last jump to the appropriate index. Multiline messages and later media can change a row's measured height.

Sender color uses the sender's participant position. **My Perspective** stores a selected display name on the conversation and changes alignment. Switching back to neutral removes that alignment without rewriting messages. The Android fixture retained Malayalam text, emoji and the selected perspective after refresh.

**Recorded Milestone 2 performance.** These final measurements came from [the parser benchmark](tests/performance.test.mjs) on the development machine. Browser checks happened separately.

| Messages | UTF-8 bytes | Parser time | Browser evidence |
| ---: | ---: | ---: | --- |
| 10,000 | 563,894 | 235 ms | Beginning and end rendered |
| 50,000 | 2,863,894 | 922 ms | Beginning and end rendered |
| 100,000 | 5,738,895 | 1,923 ms | Final message reached and reload passed |

The final offline 100,000-message check had 16 message articles mounted at the end. An earlier pass had 15. The exact count varies with layout and measurements. A useful regression condition is that mounted rows stay close to the viewport size as the archive grows. The parser timings exclude IndexedDB writes and rendering. Preview memory still grows with the number and length of parsed messages.

<a id="offline-shell"></a>
### 2.8 First offline failure — the workspace could not reopen

**Observed failure.** Online imports and large timeline tests passed. After the test host stopped, the workspace failed to reload as expected. Milestone 1 had passed an offline shell test, so relying on the earlier result would have missed this regression.

**Diagnosis.** The preview server applied a network restriction that also blocked the service worker from fetching the application resources it needed during installation. A successful online visit could render directly from the server even when the offline cache was incomplete. The restriction served a privacy purpose in the archive document, but applying it to the installer prevented the installer from doing its job.

**Fix.** We separated the responsibilities in [the preview server](scripts/preview.mjs), [the post-build script](scripts/offline.mjs) and [the service worker](scripts/service-worker.js).

| Context | What it needs | Relevant policy or behavior |
| --- | --- | --- |
| Archive HTML | Local scripts, styles, fonts and local worker startup | `connect-src 'none'` and `worker-src 'self'` |
| Service worker | Fetch known application resources from the same origin during install | Separate `connect-src 'self'` on the worker script, versioned cache and explicit asset list |
| Import worker in the final design | Read the user-selected file and write local data | Standalone script with no network requirement and a restrictive response policy |

The service worker ignores non-GET requests, different origins and paths outside its generated list. Installation caches application resources. Activation removes obsolete PastChats shell caches. Folder data and original files belong in IndexedDB. The workspace also reports an initial installation failure or an unavailable offline mode.

**Result.** The library could reopen with the host stopped and previously saved entries were present. That proved that the shell was available. The next test uncovered a different fault.

<a id="offline-importer"></a>
### 2.9 Second offline failure — the library opened but a first import failed

**Observed failure.** Selecting an iPhone TXT file with the server stopped still failed after the workspace itself could reopen. A developer who had already imported online could have missed this because prior loads can leave scripts available in browser caches.

**Investigation.** We inspected the production output and found the worker bootstrap and dependencies in generated `/_next/static/` chunks. The workspace was scoped below `/app/`. The generated startup path involved additional files outside that path. We tried broadening service worker coverage. The importer still failed to start offline. That result ruled out treating a wider scope alone as a complete fix. The precise failed request in every browser was never established.

**Final fix.** We restored the narrower scope and removed the split startup path from the importer.

1. The `worker` script in [package.json](package.json) bundles the TypeScript importer and dependencies into a standalone browser script with esbuild.
2. The worker is generated at `public/app/import-worker.js` before development and production builds. The static export includes it at `/app/import-worker.js`.
3. The dialog starts a worker at that fixed local URL. The post-build script explicitly includes it in the generated cache list and version digest.
4. The export test verifies the resource exists in the installed cache and scans the built importer for common network calls. This check is useful regression evidence, with a narrower scope than a full security audit.

**The decisive test.** We used a fresh loopback origin, loaded the workspace online, and stopped the host before the first import on that origin. We imported the iPhone transcript into a nested folder, reopened it after refresh, then imported 100,000 messages into the platform folder and reached the last message. The iPhone conversation also rendered at a 390-pixel viewport.

**Maintenance lesson.** The offline shell, offline reopening of an existing conversation and a first offline import are three different checks. Run all three. After editing worker dependencies during development, regenerate the worker and reopen the dialog. A production offline test needs a fresh production build so the cache digest includes the new worker.

<a id="milestone-3"></a>
## Milestone 3

<a id="zip-tooling"></a>
### 3.1 Windows tooling blocked the first zip.js installation and fixture setup

**Observed failures.** PowerShell rejected the unquoted package name in the initial install command. The diagnostic mentioned the splatting operator and `@zip`. The shell was interpreting the argument before npm could process it. This had a different cause from the Milestone 1 registry failure.

The quoted command succeeded and installed zip.js 2.28.0 during implementation.

```powershell
npm.cmd install "@zip.js/zip.js" --no-audit --no-fund
```

This is the historical fix for adding the package. A checkout with the current lockfile only needs the normal dependency installation. Another inspection command used a Bash-style brace expression for multiple JavaScript filenames. PowerShell reported a missing argument. Passing explicit file paths or using `Select-String -Path` with a list avoided the syntax mismatch.

**Fixture challenge.** We needed valid media containers to distinguish successful playback from unsupported playback and actual file corruption. A random byte string named `voice.opus` would fail before the browser even attempted to decode Opus. The environment had Pillow but lacked several video tooling options. We used a local Windows FFmpeg executable in a temporary fixture-tools directory to generate a real tone, test video and deliberately less portable codec samples.

The [fixture generator](tests/fixtures/generate.py) uses Python, Pillow and local FFmpeg. These tools are only used to create synthetic examples. The distributed workspace does not install or run FFmpeg, invoke an external transcoding API or upload private media. Existing small ZIP fixtures can be tested without regenerating them.

### 3.2 A convenient ZIP library could bring in an unwanted resource loader

**Design decision.** The import worker already had to start offline. The ZIP library offered optional codec and worker loading paths, including a possible fetch for WebAssembly support. An optional resource request would be difficult to reconcile with a self-contained importer and the existing network checks.

We use the zip.js core entry point, a File-backed `BlobReader`, native compression streams and `useWebWorkers: false` for zip.js itself. The last option can be confusing. ZIP work already runs in PastChats' dedicated import worker. It prevents the library from starting additional workers.

[The build-time network guard](scripts/no-network.js) replaces free fetch references in that bundle with a function that throws locally. The preview also restricts the worker's connections. The production export test reads the actual bundle from the generated application cache. This combination removes the need to download a codec during import. It also means browser support for native decompression matters. A browser without the necessary local features may fail to read an archive.

### 3.3 A ZIP may contain several TXT files and only one conversation

**Fixture case.** An iPhone export can contain `Family/_chat.txt` alongside `Family/Documents/notes.txt`. An Android example uses `Chat/WhatsApp Chat with Friends.txt`. Picking the first entry or insisting on one exact root filename would miss legitimate transcripts or import a document as a conversation.

[The ZIP reader](src/core/zip.ts) finds text candidates inside nested paths. It tries these groups in order, preferring larger candidates within a group.

1. A basename matching `_chat.txt` or `chat.txt`.
2. Other TXT names containing WhatsApp.
3. Remaining eligible TXT files.

**The filename is a hint.** The candidate must also produce a recognizable timestamp through the actual WhatsApp parser. A damaged candidate or a text document with no usable timestamp need not hide another valid transcript. A manual date override that invalidates all times can still be corrected on the same transcript when automatic detection recognizes it.

The preview identifies the selected path and warns when there are multiple eligible text files. Other readable files become attachments or unlinked gallery items. The worker imports one conversation per archive. It does not combine multiple chat histories automatically.

**Regression test.** [ZIP tests](tests/zip.test.mjs) create a ZIP whose highest-ranked `_chat.txt` contains an ordinary text attachment. The valid transcript is called `other.txt`. The test requires selection of `other.txt` and a subsequent successful read of the skipped attachment. This protects against losing a candidate merely because it was inspected during discovery.

**Residual ambiguity.** An unrelated TXT document can itself contain a WhatsApp-like timestamp. The first acceptable candidate wins. Check the source path, participants, message count and samples before confirming.

### 3.4 Keeping ZIP metadata, expanded files and parsing work bounded

**Design decision with deliberately hostile fixtures.** A small compressed file can describe much more output than the user expects. The directory, individual file sizes, number of messages and number of references can each consume memory independently. Checking only the size of the ZIP selected in the file picker would cover too little.

The implemented limits are engineering choices for this milestone. They are neither WhatsApp export limits nor guarantees that every supported device can finish an archive at the maximum.

| Resource | Enforced bound | Why it matters |
| --- | ---: | --- |
| Input ZIP and sum of declared expanded entries | 1 GiB each | Caps the input and overall expanded workload independently |
| Central directory | 8 MiB | Bounds directory data before zip.js enumerates entries |
| ZIP entries | 10,000 | Limits metadata and per-entry work |
| Normalized path | 1,024 UTF-16 code units | Bounds the keys used for matching |
| Expanded individual entry | 128 MiB | Bounds the size of one file assembled for storage |
| Per-entry expansion | 250× | Rejects extreme compression ratios |
| Transcript | 32 MiB and 250,000 parsed entries | Bounds text and parsed object growth separately |
| Transcript candidates | 32 files and 64 MiB combined | Bounds repeated trial decoding and parsing |
| Attachment references and detected links | 250,000 combined | Limits secondary indexing work |
| One extraction during a save | 120 seconds | Bounds the Dexie wait for an individual file |

**How the checks work.**

1. Before handing the ZIP to the reader, preflight examines up to the final 65,557 bytes. It checks the end-of-directory record, comment length, disk and entry counts, directory length and offset. A truncated ZIP or unsupported directory layout can fail at this stage.
2. Strict reading and overlap checks complement validation of the declared sizes. The importer rejects encrypted entries, symbolic links, traversal segments, invalid absolute paths and unsafe control characters. Directory entries and common macOS metadata are skipped for gallery purposes. The implementation never writes member paths into the user's filesystem.
3. While extracting, a writable stream counts actual output bytes. It rejects excess output and verifies the final count. CRC checking catches damaged content. The next file is processed after the current file has been handled.
4. The transcript parser and attachment index enforce their own record limits. A file of many tiny lines can be expensive even when its byte size is modest.

**Verification.** Automated cases truncate a ZIP, supply an unsafe parent path, provide a ZIP without a usable transcript and create a highly compressible 1 MiB entry. The mixed fixture deliberately changes a byte of one stored file after generating the ZIP. This exercises per-entry CRC handling independently of directory validation.

**Trade-offs.** The reader targets ordinary single-part stored and Deflate ZIPs. Oversized, ZIP64-directory, multipart and encrypted exports are outside the supported path. A legitimate repetitive export can hit a safety limit. CRC detects accidental damage and cannot establish author identity or authenticity. The importer still holds the parsed transcript, asset metadata and parts of the current file. Browser storage buffers, image decoding and the JavaScript runtime can add further memory pressure.

<a id="matching"></a>
### 3.5 Matching attachments when names collide

**Fixture case.** Both `one/duplicate.jpg` and `Family/two/duplicate.jpg` exist in [Family.zip](tests/fixtures/Family.zip). One message refers to `duplicate.jpg`, another to `two/duplicate.jpg`. Storing files in a dictionary keyed only by the last component could overwrite one original or display the wrong person's photograph.

[Attachment matching](src/core/archive.ts) recognizes common English Android and iPhone markers, omitted-media text and selected WhatsApp filename patterns. It builds separate lookup lists, retaining all candidates for a key. It normalizes slash direction and Unicode and removes display-direction marks for matching. It retains the original message content in storage.

The search priority for a transcript at `Family/_chat.txt` is as follows.

| Priority | Search | Example outcome |
| ---: | --- | --- |
| 1 | Exact path relative to the transcript directory | `two/duplicate.jpg` finds `Family/two/duplicate.jpg` |
| 2 | Exact path from the ZIP root | A fully specified member path can match directly |
| 3 | Case-insensitive relative path, then root path | A case change can be tolerated if one candidate remains |
| 4 | Case-insensitive basename for a bare filename only | The unique Opus filename finds its file in the Audio directory |
| 5 | Keep unresolved references visible | Two basename matches are ambiguous. Zero matches are missing |

A collision at the best available priority stays ambiguous. The importer does not choose the first match on disk. The explicit path still resolves correctly in the same archive. Two entries with exactly the same normalized path retain different entry indexes. A separate test builds two such metadata records and checks that neither receives an arbitrary reference.

**What users see.** Unlinked readable files remain available in galleries with their paths. Missing or ambiguous references appear in the timeline and relevant gallery. An omitted marker can only establish that a file was absent from this export. No application can reconstruct the original bytes from that placeholder. Localized markers outside the recognized patterns can remain ordinary text, with the corresponding file listed as unlinked.

### 3.6 Estimating storage without relying on a promise of free space

**Fixture case.** An archive can fit as a compressed file and exceed the remaining browser quota when expanded. Another tab may also write data between preview and confirmation. Even a correct estimate at preview time cannot reserve capacity.

[The worker](src/workers/import.worker.ts) asks for the browser's storage estimate before returning the preview and again before the save. When both quota and usage are available, it compares their difference with a conservative estimate. The calculation rounds the following sum up to a whole byte.

```text
1.10 × declared attachment bytes
+ 2 × transcript bytes
+ 512 × message count
+ 2,048 × asset count
+ 1,048,576 bytes
```

The overhead allowances cover the text representation, rows, indexes and a margin. They are estimates. A missing browser estimate is disclosed in the preview. Known insufficient space produces a clear error. An unavailable estimate leaves the transaction as the final safeguard.

**Atomic save.** [The database code](src/db/library.ts) validates the WhatsApp destination, extracts and adds original file Blobs sequentially, writes asset metadata and messages in batches of 1,000 and adds the conversation with its report. All those writes share one transaction. The worker records elapsed time and the estimated storage delta after the commit as an optional update. Failure to record a measurement cannot turn an already committed archive into a reported failed import.

**How we proved rollback.** [The storage test](tests/storage.test.mjs) uses the bundled worker with fake-indexeddb. It temporarily makes the second add to the file table throw `QuotaExceededError`. Failing on the second write matters because the first file has already been accepted by the transaction.

| Checkpoint | Conversations | Messages | Asset rows | File Blobs |
| --- | ---: | ---: | ---: | ---: |
| After injected failure | 0 | 0 | 0 | 0 |
| After restoring normal writes and importing Family.zip | 1 | 14 | Report includes one corrupt entry | 10 |
| After cancelling another import | 1 | 14 | No second conversation published | 10 |

The first row is directly checked across all four stores. The test checks conversation, message and file counts after cancellation. The exception is injected in a test environment. We did not fill a user's disk or exhaust a real browser profile.

<a id="cancellation"></a>
### 3.7 The hardest failure — cancellation hung during ZIP extraction

**Observed failure.** The initial ZIP abort test passed. It aborted the signal before asking the ZIP reader for an attachment. That established that a cancelled read was rejected. It did not cover cancellation during a database transaction that was already waiting for an extraction.

**Why ZIP changed the problem.** A TXT save mostly waits on IndexedDB writes. ZIP saving adds a different asynchronous operation between those writes. Dexie needs the transaction to stay alive until the decompression promise produces a result. `Dexie.waitFor` does that. Closing the transaction underneath that wait, or waiting indefinitely for the stream to stop, can leave the request without a completion message.

#### Attempt 1 — immediately abort the transaction

The first approach connected the cancellation signal directly to the active transaction's abort method. A stronger test cancelled after the worker had begun reporting extraction progress. The Node test runner reported a cancelled test rather than a normal assertion failure.

```text
failureType: 'cancelledByParent'
Promise resolution is still pending but the event loop has already resolved
```

This distinction mattered. The runner had no final worker result to assert against. A test run showing zero failed assertions could still contain an unresolved cancelled test.

#### Attempt 2 — let the ZIP stream settle before completing rollback

We avoided directly aborting the transaction while an extraction was active, then checked the abort signal when the wait returned. The automated storage test now passed. In the browser, however, the synthetic 10,000-message ZIP reached the cancellation request at 20% and then stopped producing a terminal response. The follow-up Android import did not start.

That discrepancy ruled out accepting the first green test as proof of a complete fix. The browser still depended on the pending asynchronous operation returning control. The offline cache was also a possible source of an older worker during repeated local builds.

#### Final change — give the database wait an independent cancellation path

The final implementation races the current extraction against a promise rejected by the abort signal. The following is simplified pseudocode for the relevant section of `saveImport`.

```text
Begin one database transaction
For each original file
    Check whether cancellation was already requested
    Register a one-time listener that rejects the interruption promise
    Start reading this entry with the same abort signal
    Wait inside Dexie for the first result of extraction or interruption
    Remove the listener in a finally block
    Check the signal again before writing the Blob
    Add the completed Blob to this transaction
Check the signal between metadata and message batches
Check before and after adding the conversation
Commit only if the transaction callback completes successfully
```

The abort signal still asks the ZIP reader to stop. The independent rejection allows the database wait to finish even when the native stream has not finished closing. Throwing from inside the transaction gives Dexie control of rollback. Removing each listener prevents previous entries from accumulating abort handlers. The worker then reports cancellation to the dialog. A completed commit still wins a late cancellation.

#### Proving the fix in the browser

We temporarily traced the worker's cancellation handler, the interruption listener, the cleanup block and the transaction error path. The observed sequence reached the catch handler and returned a cancelled response. The next Android archive saved successfully. We repeated the test, checked the ordinary production worker and a separate copy of it, and repeated it with the workspace open.

The folder contained exactly one large conversation, the one intentionally allowed to complete. The repeated small Android imports were expected. No cancelled large conversation appeared. The temporary trace scripts, local test pages and fixture copies were removed from the static export. The tests used a separate origin.

**What the evidence establishes.** Cancellation completed repeatedly in the tested browser and the next import could write to the same database. The independent interruption path removes reliance on stream completion. The traces do not establish that every earlier stall had precisely the same low-level cause. Maintaining both the automated and real-browser checks matters.

**Progress interpretation.** With attached file bytes, extraction accounts for the first 70% of save progress and message batches account for the remainder. Without attached bytes, message batches span the full save scale. A 20% cancellation refers to the displayed progress, not the twentieth file or 20% of elapsed time. A progress reading of 100% can precede the final transaction result. The worker's saved response confirms completion.

### 3.8 Keeping media previews responsive and releasing memory

**Design decision.** A folder listing should not read hundreds of megabytes of media. A thumbnail grid should not create a permanent browser URL for every stored file. Moving between chat and gallery views should not leave old image decoders and Blob URLs referenced indefinitely.

Version 3 stores attachment descriptions and original bytes separately. `assets` and `files` both use `[conversationId+index]`. A second index `[conversationId+group+index]` lets [Gallery](src/features/viewer/Gallery.tsx) retrieve up to 48 descriptions for one group. Messages hold attachment metadata for inline display. Original Blobs remain in the file store until a preview or download requests them.

[The attachment component](src/features/viewer/Attachment.tsx) handles the lifetime of a preview.

1. An intersection observer watches a margin of 180 pixels around the viewport. Nearby items can begin loading before they scroll fully into view.
2. A file read uses the conversation ID and entry index. A cleanup flag prevents an obsolete asynchronous request from publishing a new URL after the component has gone away.
3. Where supported, the image decoder produces a bitmap and a canvas scales it to at most 480 pixels on its longest side. The temporary bitmap is closed in a cleanup block. If thumbnail generation fails, the component can fall back to the typed original.
4. Images and WebP stickers use local image elements. Audio and video use native controls with metadata preloading. A full-screen dialog loads the original media. Closing it returns to the inline view.
5. Preview cleanup revokes the generated URL and releases the local preview state. Download URLs are released separately after a short delay so the browser can begin reading the file.

**Trade-offs.** Generating a small thumbnail can still require decoding a large source image. Scrolling an audio or video item out of range may stop playback. A canvas thumbnail can represent only a still frame of animated content. These lifecycle measures reduce retained work. They do not establish a fixed browser memory ceiling.

### 3.9 A valid file extension did not guarantee playback

**Observed fixture behavior.** The mixed archive contained a working WebM, an Opus voice note, a JPEG, a WebP sticker, an AVI with FFV1 video and an MP4 with MPEG-4 video. The test browser showed the expected JPEG and sticker, displayed the Opus controls with the clip duration and advanced the WebM test pattern during playback. The AVI and unusual MP4 could not be previewed.

There are three distinct decisions.

| Check | Question answered | Failure handling |
| --- | --- | --- |
| ZIP extraction and CRC | Can the member be recovered with the expected size and checksum? | A damaged entry is marked corrupt and no usable Blob is claimed |
| Preview allowlist and header checks | Does the file resemble a supported type? | Unsupported or mismatched content remains stored for download |
| Browser decoder | Can this browser display or play this particular file? | A native error marks the preview unsupported and updates the report |

For example, an MP4 header can identify a container without identifying a playable video stream. [Header checks](src/core/archive.ts) intentionally do not promise playback. The viewer records a native failure through `recordPlaybackFailure` in [the database](src/db/library.ts). It checks that the asset was still counted as available before adjusting counts, so repeated failures do not repeatedly increment the unsupported total.

Unsupported originals remain stored. The storage test compares the bytes of entries classified as unsupported during import with bytes extracted independently from the fixture. This comparison is separate from testing a browser's Download button. A damaged ZIP member that failed verification has no trustworthy extracted original to offer. Keep the source ZIP for investigation.

### 3.10 Preventing imported documents and links from running active content

**Fixture cases.** The mixed archive includes a text note containing literal script markup and an HTML file containing a remote image and script. A separate test presents HTML bytes under a JPEG filename. A document preview that inserted raw markup or opened an imported page in a frame could execute content or request a remote image.

**Fix and checks.**

- TXT, Markdown and CSV are rendered as plain React text inside a preformatted element. At most 32 KiB is read for the preview. The sample Malayalam note and the literal script text appeared as text in the browser.
- HTML, SVG, PDF, Office files and unknown formats have no embedded document renderer. The HTML fixture showed an unsupported preview and a download control. The fake JPEG failed the expected image signature check.
- A download uses the stored bytes with a binary content type, a sanitized basename and a protective suffix for selected active file extensions. Opening a downloaded file in another application is outside the workspace's protections.
- The Links tab contains detected HTTP and HTTPS text with copy controls. The fixture produced two inert link rows. It does not request a title, thumbnail or remote preview. Repeated URLs can appear more than once.
- The workspace allows local Blob images and media while blocking external network connections, frames and objects. The same restrictions appear in the exported document and the preview response policy. A static host with an additional older policy can still block Blob media, so compare its actual response headers with [the deployment policy](docs/architecture.md).

These controls apply inside PastChats. A signature check is a preview eligibility check. It cannot certify that a downloaded file is safe to open elsewhere.

<a id="health"></a>
### 3.11 Making sense of a report with more categories than files

**Observed fixture behavior.** After the browser attempted the relevant previews, the [Health dialog](src/features/viewer/Health.tsx) for Family.zip showed these values.

| Metric | Value | Explanation |
| --- | ---: | --- |
| Messages | 14 | All parsed entries in the selected transcript |
| Participants | 2 | Alex and മീര |
| Original files saved | 10 | Includes unsupported files whose bytes were preserved |
| Missing attachments | 2 | One reference to `lost.jpg` and one omitted-media marker |
| Ambiguous references | 1 | A bare filename had two possible matches |
| Corrupt ZIP entries | 1 | The intentionally damaged `broken.jpg` failed verification |
| Unsupported previews | 3 | HTML, AVI and the MP4 after the browser reported its decoder failure |
| Unlinked files | 1 | One duplicate image had no definitive message reference |
| Attachment data | 96.4 KiB | The total size of saved attachment bytes |

The gallery displayed 10 Media items, one Audio item, three Documents items and two Links. Gallery rows include unresolved references, and links take no file Blob. Health metrics also overlap. An unlinked file can still have been saved, and an unsupported file can still be downloaded. Adding every row of this table would produce an incorrect total.

The pre-save report is based on directory information and transcript matching. Individual checksums and file headers become known during extraction. A codec issue can emerge only after the browser tries to play an item. Health therefore reflects the evidence collected so far. It does not continuously reread IndexedDB to detect later corruption. Older Milestone 2 conversations remain readable but lack the gallery index. Reimporting the original creates another conversation.

### 3.12 The browser file picker and download automation timed out

**Observed testing limitation.** The automated ZIP chooser did not reliably complete. Waiting for the browser download event also timed out. Neither timeout established whether the corresponding operating-system dialog would work for a person using the app directly.

**Workaround.** We created a temporary test page on the isolated loopback preview. It constructed File objects from local synthetic ZIP fixtures and sent the same read and save requests to the built import worker. The resulting records were written to real browser IndexedDB. We then opened those records in the normal PastChats workspace and exercised the timeline, galleries, full-screen image, media controls, health dialog and reload.

The helper supplied only test data. It bypassed the native file-selection step and the normal manual preview confirmation. Its fixture-loading code was excluded from the final export. The application itself continues to receive user-selected files locally.

**What remains unverified.** The project tests establish that unsupported stored bytes match the fixture originals. They do not prove that the browser saved a file under the expected name to the operating system. The [manual checks below](#manual-zip) close that gap on a target browser. The distinction matters when diagnosing whether a failure occurred during import, preview or delivery to disk.

### 3.13 Separating import time, disk growth and memory

**Measurement problem.** The ZIP file size, size of stored originals, browser-estimated origin usage and memory in use during extraction answer different questions. Comparing them as though they represented the same resource can make a successful import look like an unexplained leak.

| Synthetic archive | Entries in chat | File Blobs saved | Saved attachment data | Browser import time | Estimated storage increase |
| --- | ---: | ---: | ---: | ---: | ---: |
| Family.zip | 14 | 10 | 96.4 KiB | 0.12 s | 143.5 KiB |
| large.zip | 10,000 | 64 | 64.0 MiB | 2.42 s | 66.6 MiB |

The large fixture contained 64 separate 1 MiB binary files and a compressed transcript. We reopened its conversation after refresh and verified the recorded totals. The extra approximately 2.6 MiB of origin usage is consistent with additional message rows, metadata and indexes. The browser reports an origin-wide estimate, so we cannot attribute every byte of the difference to a specific table.

**Timing boundary.** The worker adds the time spent preparing the preview to the time spent saving through the successful transaction commit. It excludes the time a person spends reviewing the preview, creation of the synthetic file and rendering the conversation. Measurements are best effort and can be absent if the browser lacks an estimate or the post-commit update fails.

**Separate Node extraction measurement.** [The measurement script](scripts/measure-zip.mjs) opened the large fixture as a file-backed Blob, parsed and matched the transcript, read the members sequentially and sampled process memory during progress and after file reads.

| Measurement | Start | Highest observed |
| --- | ---: | ---: |
| Process resident memory, including native allocations | 74.2 MiB | 156.1 MiB |
| JavaScript heap in use | 11.7 MiB | 22.0 MiB |

The Node run took 2.418 seconds. Its similarity to the browser timing is incidental. This run excludes browser IndexedDB writes and viewer decoding. Sampling can miss a short-lived peak. Heap memory is part of process memory, so adding the two columns or summing the two memory categories would double-count. Browser process memory remains unmeasured.

<a id="stale-preview"></a>
### 3.14 The regular preview still showed the previous milestone

**Observed failure.** The updated build passed. The separate test origin had working ZIP media. Yet the regular workspace still advertised TXT imports only. A terminal had printed a startup address, and the browser could open the workspace. Those two observations made the server look healthy.

**Investigation.** A direct request to the regular loopback port could not connect. The already-installed worker could serve a cached shell without that server. An old tab can also keep an earlier service worker active while a replacement waits. The problem involved both server reachability and the lifecycle of a cached application.

**Fix.** We restarted the static preview in a context reachable by the browser. The public landing page, outside the offline workspace scope, now advertised TXT and ZIP. We navigated away from the older workspace and reopened it. The workspace then also advertised both formats. This preserved the local archive records.

**Maintenance procedure.** Check the public page, the response from the server and the workspace separately. A cached workspace alone cannot establish that the new files are being served. After a production rebuild, allow an online visit to install the update, close all workspace tabs on that origin and reopen the same URL. Keep development and production previews on different origins when testing offline behavior. Avoid clearing the full site storage as an update mechanism.

<a id="regression-checks"></a>
## Reproduction and regression checks

### A. Verify the build and every test group

Use the Node version guidance in [the README](README.md). The original checks ran on Windows with Node 22.15. For an existing project with dependencies installed, run the following from the project root in PowerShell. Run each command only after the previous one succeeds.

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run typecheck
```

Build first. Some checks skip themselves if the generated worker or static export is absent. A green summary with skipped tests is weaker evidence than the completed Milestone 3 result of **25 passed, zero failed, zero cancelled and zero skipped**.

| Test file | Tests | What a failure points to |
| --- | ---: | --- |
| [export.test.mjs](tests/export.test.mjs) | 3 | Prototype checksum, metadata, sitemap, workspace policy or cache contents |
| [library.test.mjs](tests/library.test.mjs) | 6 | Invalid tree mutation, Unicode names, deletion scope or identity |
| [whatsapp.test.mjs](tests/whatsapp.test.mjs) | 6 | Header grammar, dates, encoding, reconstruction or chunk boundaries |
| [performance.test.mjs](tests/performance.test.mjs) | 3 | Incorrect count, warnings or final row at 10k, 50k or 100k |
| [zip.test.mjs](tests/zip.test.mjs) | 6 | ZIP discovery, reference matching, malformed data, limits or cancellation |
| [storage.test.mjs](tests/storage.test.mjs) | 1 | Worker save, quota rollback, stored bytes or interrupted transaction |

For a quick ZIP iteration, regenerate the worker before running the focused tests. This avoids exercising a stale compiled importer.

```powershell
npm.cmd run worker
node --experimental-strip-types --test tests/zip.test.mjs tests/storage.test.mjs
```

### B. Reproduce the mobile and offline checks on an isolated origin

1. Choose a free loopback port that has never loaded this build. Use only synthetic files. The example below starts a static preview in the current terminal.

   ```powershell
   $env:PORT = "3117"
   npm.cmd run preview
   ```

2. Open `http://127.0.0.1:3117/app/` and let the production workspace install its offline resources. Keep the origin unchanged throughout this check. Avoid importing anything while the server is online if testing first offline use.
3. Create nested WhatsApp folders with long multilingual names. Rename one, create an empty conversation, favorite it and move it. At 390 pixels wide, verify the current breadcrumb remains visible and earlier folders can be reached.
4. Stop only this test server with Ctrl+C. Reload the workspace. Confirm the tree, move and favorite persist. If the shell fails to open, start at [offline installation](#offline-shell).
5. Import [ios.txt](tests/fixtures/ios.txt) into the nested folder while the host remains stopped. Save, reopen and reload. If the shell works but preview fails, inspect [the importer bundle](#offline-importer).
6. Try [ambiguous.txt](tests/fixtures/ambiguous.txt) under both date orders. Check that confirmation requires a choice. Then try [malformed.txt](tests/fixtures/malformed.txt) and verify the flagged lines are 1, 3 and 4.
7. For larger TXT samples, use the optional command below. After importing the 100,000-message sample, press Last, verify `Synthetic message 100000 🌻`, reload and return to the end. Repeat in a separate import and cancel during saving. Confirm the library count is unchanged after cancellation.

```powershell
$env:WRITE_FIXTURES = "1"
node --experimental-strip-types --test tests/performance.test.mjs
```

<a id="manual-zip"></a>
### C. Reproduce ZIP matching, cancellation and downloaded-file checks

1. Use [Android.zip](tests/fixtures/Android.zip) and [Family.zip](tests/fixtures/Family.zip) with the workspace's **Import chat** control. Confirm the preview selects the expected transcript path and accepts a WhatsApp destination. For Family.zip, compare the 14 entries and two participants before saving.
2. Open the saved Family conversation. Verify the image caption, voice note, WebM, sticker and inert document text. Open and close a full-screen image. Check that the explicitly named duplicate resolves while the bare name is ambiguous.
3. Visit Media, Audio, Documents, Links and Health. Check the [recorded report](#health). Codec-dependent counts may differ on another machine. A different native playback result alone does not prove corruption.
4. To exercise the outstanding download check, save a known synthetic file using its download control. Compare its bytes against the corresponding intact ZIP member. The following optional PowerShell check uses Python's standard library and compares an unsupported AVI without opening it in a player. Replace the download path with the actual saved location.

   ```powershell
   $download = "C:\path\to\unsupported.avi"
   python -c "import pathlib,sys,zipfile; z=zipfile.ZipFile('tests/fixtures/Family.zip'); data=z.read('Family/unsupported.avi'); sys.exit(0 if data==pathlib.Path(sys.argv[1]).read_bytes() else 1)" $download
   $LASTEXITCODE
   ```

   An exit code of zero indicates equal bytes. Investigate any error or nonzero result. This procedure is provided for repeatable verification. The operating-system save step was not observed during the automated browser run.

5. For the optional large ZIP, follow the [fixture-generation instructions](docs/zip-import.md). Regeneration rewrites the small fixtures too, so use an isolated working copy if their existing bytes need to stay fixed. The already generated large sample can be measured directly with `node --experimental-strip-types scripts/measure-zip.mjs`.
6. Record the initial library count, start a large ZIP import, then cancel during extraction. Verify the progress state ends, no additional conversation appears after refresh and a small Android import immediately succeeds. Repeat during the message-writing phase. The automated storage test provides the additional table-level checks that are invisible in the UI.
7. Complete one large import. Compare the stored byte count, elapsed time and estimated usage change in Health. Check that the second page of Documents is reachable for 64 binary attachments. Report measurements with the browser, sample size and phase being measured.

<a id="remaining-limits"></a>
## Remaining limits and how to interpret them

| Area | Status at the end of Milestone 3 |
| --- | --- |
| Permanence and recovery | IndexedDB survives ordinary refreshes. Site data loss can remove the library. Keep independent original exports. Portable backup and restore are still pending. |
| Privacy | The workspace processes the selected data locally. The controls and tests described here do not provide application-level encryption or constitute a full security audit. |
| Parser accuracy | Numeric dates and several writing systems are supported. Localized headers, sender names with delimiters, pasted logs and mixed date orders can still require review. |
| Attachment matching | Explicit paths and unique names work. Missing bytes, ambiguous duplicates and unrecognized localized markers require the source export or human review. |
| Media | Playback depends on native browser decoders. Document previews are limited to plain text. There is no transcoding. |
| Existing conversations | Older imports stay readable. Importing again creates a separate conversation. Automatic merging and deduplication remain pending. |
| Browser verification | Physical devices, additional browser engines, native ZIP picker completion, final operating-system downloads and browser peak memory remain unverified in the recorded Milestone 3 run. |
| Scope | Telegram and Messenger folders exist. Their parsers, search, filtering, text-only sharing and portable backup belong to later work. |

<a id="milestone-3-follow-up"></a>
### Milestone 3 follow-up

**Duplicate paths.** The initial fixture tested identical basenames in different folders. A metadata-only test also passed two objects with the same full path directly to the matcher. Neither test asked the ZIP reader to accept two actual entries at the exact same path. When we generated that archive, zip.js in strict archive mode rejected it before the matcher could run.

The reader now allows the duplicate-name and unsorted-directory warnings explicitly. It keeps strict filename validation, checks local headers, rejects appended data and checks the first offset, declared sizes and total compressed length. A test renames a member in both ZIP headers while retaining different contents. Both original files remain readable, the preview warns about the duplicate path and the message stays ambiguous.

**Gallery consistency.** A generic omitted marker was previously classified as a document by the filename fallback. New imports route omitted media into Media and voice notes into Audio. An omission cannot resolve to a file of the same name. Family.zip now shows 11 Media, one Audio, two Documents and two Links rows. Playback failures recorded in the gallery are checked against the current message page on reload. The browser confirmed that the unsupported MP4 remained flagged.

**Verification gaps closed.** A repeat browser check selected Family.zip through the regular file input, reviewed the transcript and confirmed the import. The downloaded notes.txt matched all 68 bytes of the original. The local benchmark measured a 5.22 MiB page-and-worker memory snapshot during the large preview. Peak browser usage remains unknown. See [the repeatable benchmark and final measurements](docs/zip-import.md). The production build, typecheck and all 27 tests passed, including eight ZIP tests.

### What to record when a new problem appears

For future incidents, record the build and browser, the original symptom, whether the origin was fresh or previously cached, the smallest synthetic fixture that reproduces the behavior, the expected and actual results, the first attempted fix, the final change and the regression check. For import failures, include the phase, progress percentage, record counts before and after reload, and whether the next import succeeds. Keep private messages, participant names and original user attachments out of diagnostic notes.

## Milestone 3 incident log from the repeat verification

This addendum expands the [earlier follow-up](#milestone-3-follow-up). It records what failed during the second pass, how we isolated each cause, and which checks now pass. The earlier measurements and open questions describe the original run. The results here describe the later build.

### 3.15 A duplicate-path test passed at the wrong layer

**What we saw.** The original mixed-media fixture contained two pictures called `duplicate.jpg` in different directories. That case passed. We also handed two identical path strings to the matching function and confirmed it reported an ambiguous reference. Both checks appeared to cover duplicate filenames.

When we tried a ZIP with two real members at the exact same path, the suite finished with **26 passes and one failure**. The failing test was `two ZIP members with exactly the same path keep independent original bytes`. The importer returned the following error.

```text
ZIP verification failed. Check the archive and transcript for damage.
```

**Why the previous tests missed it.** Different directories give the two pictures different full paths. The metadata-only test bypassed the ZIP reader entirely. In the failing case, zip.js detected the repeated path while finishing directory enumeration. Its strict archive mode rejected the file before our matching function could decide what to do with the two entries.

**How we built a reliable reproduction.** The test ZIP writer normally prevents the creation of duplicate paths. We wrote two equal-length paths, `data/a.bin` and `data/b.bin`, with different payloads, `one` and `two`. After closing the ZIP, we replaced the second path with the first in the member header and the central directory. The equal lengths kept the offsets intact. Both payloads retained their original checksums. The transcript referred to `data/a.bin` once.

**What changed.** [The ZIP reader](src/core/zip.ts) now uses balanced directory parsing with explicit validation. It accepts duplicate-name and unsorted-directory warnings. It rejects other directory warnings. Strict filename validation, local filename and header comparisons, entry overlap checks, CRC verification and output limits remain enabled. The preview explains that repeated paths are preserved separately.

**What proves the fix.** [The regression test](tests/zip.test.mjs) opens the binary ZIP, checks for the duplicate-path warning, verifies the message is ambiguous and reads both entries independently. It must recover `one` followed by `two`. Checking only the number of saved files would miss a bug that saved the first payload twice. The corrected test passed.

### 3.16 Accepting duplicate names required additional malformed-archive checks

**Risk identified during the fix.** Changing the archive parser's strictness could admit unrelated directory inconsistencies. We needed a way to distinguish a harmless name collision from implausible offsets, lengths or trailing content.

**Checks we added or retained.**

| Input condition | Expected handling | Why it matters |
| --- | --- | --- |
| Two entries have identical names but distinct contents | Preserve both by entry index and flag the reference | A path alone cannot identify the intended attachment |
| Central directory lists entries out of physical order | Permit this warning while applying entry validation | Directory order alone does not establish corruption |
| The first local entry begins at a nonzero offset | Reject the archive | This importer expects a standard export starting at the first member |
| Declared compressed sizes add up to more than the ZIP file contains | Reject before attachment extraction | The directory claims more compressed data than the file can hold |
| Extra bytes follow the end record | Reject the archive | Unexpected trailing data falls outside the supported format |

We extended the malformed-archive test with two modifications to the valid Android fixture. One appends trailing data. The other reads the directory offset from the end record and changes the first member's declared compressed length to one byte more than the entire input. Both must be rejected. These checks run alongside the existing truncated-directory, unsafe-path, missing-transcript and excessive-expansion cases.

### 3.17 A source or storage failure could be mistaken for a damaged attachment

**Found during code review.** The reader tries other TXT candidates when an individual text attachment cannot be decoded. During saving it can also mark a damaged member as corrupt and continue with the rest of a usable archive. Those recovery paths were too broad. They could catch an error indicating that the source file had become unreadable or that the browser had run out of storage.

**Why this mattered.** Continuing after an actual CRC failure can be useful. Continuing after losing access to the source could classify several healthy attachments as corrupt. A quota failure needs to end the save so the transaction can roll back.

**Fix.** The ZIP reader now propagates `QuotaExceededError`, `NotReadableError` and `NotFoundError` through candidate selection and member extraction. [The worker](src/workers/import.worker.ts) checks quota errors before the generic read-error branch. During preview this lets it explain a storage problem before any archive is created. During save, the exception escapes the transaction callback so Dexie can roll back pending writes.

**Evidence boundary.** [The storage test](tests/storage.test.mjs) injects a quota error on the second database file write and verifies that all four new record sets are empty. We did not physically disconnect a storage device or reproduce every browser-specific source-read exception. The latter cases are defensive handling identified during review.

### 3.18 Omitted media appeared under Documents and could match a misleading filename

**Symptom.** The mixed fixture initially showed ten Media rows and three Documents rows. One of those document rows was the WhatsApp marker `<Media omitted>`. It had no extension, so the ordinary filename classifier fell back to a document. A similarly named archive member could also be mistaken for the missing file.

**Fix.** [The attachment matcher](src/core/archive.ts) now interprets recognized omission markers independently of filename matching. It creates a missing reference in the relevant gallery. A genuine file with the same label retains its own entry and gains no reference from the marker.

| Transcript marker | Gallery on a new import | State |
| --- | --- | --- |
| `<Media omitted>` | Media | Missing |
| `image omitted`, `video omitted` or `sticker omitted` | Media | Missing |
| `voice message omitted` or `audio omitted` | Audio | Missing |
| `document omitted` | Documents | Missing |

**Regression evidence.** The automated case included five omitted markers and a real file whose name was `voice message omitted`. All five references remained missing, and the real file retained zero references. The browser showed **11 Media rows and two Documents rows** on a fresh Family.zip import. There was still one Audio entry and there were still two Links. The number of stored originals stayed at ten. We corrected the classification without creating a file or recovering absent bytes.

**Existing data.** Gallery assignments are stored at import time. This change affects newly indexed conversations. There was no bulk migration of older conversations. Reimporting creates a separate conversation, so the original should be kept until the replacement has been reviewed.

### 3.19 Health remembered a failed codec while the chat still had the original preview state

**Symptom and cause.** The MP4 fixture passed its container-header check during import. The browser rejected its codec when the gallery brought it into view. Health and the asset table recorded the failure, but each message also held a copy of the attachment metadata from import time. Reopening a chat could therefore attempt a preview that the gallery had already marked unsupported.

**Fix.** [The message page loader](src/db/library.ts) collects the indexes of attachments still marked available on the requested page. It removes duplicate indexes, reads the corresponding asset metadata in one bulk operation and applies the recorded unsupported state to the rows returned for display. Text-only pages skip the additional lookup. This operation does not fetch the original file Blobs or scan every message in the conversation.

**Browser verification.**

1. We opened the freshly imported Family.zip conversation. Health initially showed two unsupported previews, covering the HTML file and AVI.
2. We scrolled until the unusual MP4 reached the lazy-loading area and the browser attempted to decode it. Health then showed three unsupported previews.
3. We reloaded the conversation, selected Chat and jumped to the last messages. The MP4 still displayed **Preview unsupported** and retained its download control.
4. The corrupt JPEG and missing references remained separate from the codec warning. Health also displayed the two extracted links.

A count that changes when a previously unseen file enters the viewport is expected. Repeated attempts on the same rejected file should not inflate the count. The outcome can differ across browsers with different decoders.

### 3.20 The original browser workaround left two gaps in the evidence

**Earlier obstacle.** File selection and download automation timed out during the initial browser run. A temporary local fixture page let us test the production worker, database and viewer, but it bypassed the normal file input and confirmation controls. A database byte comparison also stopped short of checking the downloaded file on disk.

**How we verified file selection.** In a separate test library we opened Import chat, waited for the file chooser, selected the existing synthetic Family.zip through the actual file input and inspected the preview before saving. The preview selected `Family/_chat.txt`, listed 14 messages, two participants, 11 candidate files, two missing references, one ambiguous reference and two links. The participants included a Malayalam name. We confirmed the WhatsApp destination and opened the saved conversation.

**Why 11 files became ten saved originals.** The preview inventories the directory before full extraction. During saving, one deliberately damaged JPEG failed verification. The report correctly recorded ten saved files and one corrupt entry. The difference was expected and independent of the two missing transcript references.

**How we verified the download.** We opened Documents and selected the download control for the synthetic `notes.txt`. We waited for the browser's completed download event and compared the resulting file on disk with the bytes of `Family/Documents/notes.txt` read from the fixture. The comparison returned true for all **68 bytes**. This confirmed the complete path from ZIP member through IndexedDB to a saved browser download. The note contained Malayalam and literal script markup, which the preview displayed as text.

**What this closes.** The regular ZIP picker, preview, confirmation and one text download have now been exercised end to end in the desktop test browser. The earlier automation timeouts did not establish a defect in the file input or download code. Other browser engines, physical phones and every possible download type remain outside that check.

### 3.21 Browser memory could not be inferred from the Node extraction benchmark

**Measurement gap.** The original extraction script measured the Node process while reading archive members. It could not tell us how much memory the browser attributed to the preview page and dedicated worker. A second problem was that waiting for a memory sample could inflate the recorded import time.

**Fix to the measurement procedure.** We added [a synthetic benchmark page](tests/zip-benchmark.html) and an opt-in mode in [the preview server](scripts/preview.mjs). The benchmark runs on a separate loopback port. Its response headers enable the browser's cross-origin isolation requirement for the memory API. The normal preview and production static export do not include these fixture routes. We checked the export for ZIPs and benchmark files and found none.

The runner measures the read phase, pauses with the parsed transcript held by the worker, requests a browser memory sample when supported, and measures the save phase separately. The reported import duration adds the read and save times. It excludes fixture loading and the wait for memory sampling. The runner takes browser storage estimates immediately before and after the save. Each completed run creates a test conversation.

**What changed between runs.** The earlier figures remain in section 3.13. The following observations came from the final repeat run.

| Measurement | Family.zip | large.zip |
| --- | ---: | ---: |
| Messages | 14 | 10,000 |
| Saved original files | 10 | 64 |
| Saved attachment data | 96.4 KiB | 64.0 MiB |
| Browser read and save time | 0.531 seconds | 5.335 seconds |
| Estimated origin storage increase | 679.5 KiB | 64.25 MiB |
| Browser memory at preview | Sampling disabled | 5.22 MiB |
| Portion attributed to the dedicated worker | Sampling disabled | 3.89 MiB |

**Why the numbers need context.**

- The browser attributed 5,474,831 bytes to the benchmark page and workers at preview. The 4,078,552 bytes attributed to the import worker are included in that total. Adding the two would count the worker twice.
- The sample was taken before attachment extraction. The browser can allocate additional memory during decompression, file storage and media decoding. A 5.22 MiB preview reading cannot establish a peak memory requirement for a 64 MiB archive.
- The repeat Node extraction took 2.154 seconds. Sampled resident process memory rose from 73.4 to 159.3 MiB, and JavaScript heap usage rose from 12.7 to 20.9 MiB. The Node run does not include the browser database transaction.
- The benchmark waits for the worker's saved response. Health records elapsed processing through transaction commit. For Family.zip the benchmark returned 0.531 seconds while Health displayed 0.45 seconds. Their timing boundaries differ.
- Storage estimates cover the entire origin and can change as the browser accounts for earlier writes. A single timing difference between runs is insufficient to attribute a performance regression to a particular code change.

**Reproduction.** With a production build and the generated large fixture present, start the isolated runner from the project root.

```powershell
node scripts/preview.mjs --zip-benchmark
```

Open the [local benchmark](http://127.0.0.1:3118/benchmark), leave memory sampling enabled and select large.zip. Let the sample finish before interpreting the result. Open the test library to inspect the saved conversation. The [ZIP notes](docs/zip-import.md) include the fixture-generation commands and measurement boundaries.

### 3.22 Final verification record for this follow-up

| Check | Recorded result |
| --- | --- |
| Production static build and TypeScript check | Passed |
| Automated tests | 27 passed, zero failed, zero cancelled and zero skipped |
| ZIP-specific tests | Eight passed, including the two new cases for missing markers and repeated full paths |
| Normal ZIP selection and confirmation | Family.zip opened as a 14-message conversation |
| Unsupported playback after a reload | The MP4 warning and original download control remained visible |
| Browser download compared with its ZIP member | All 68 bytes matched |
| Fixture isolation | No ZIP or benchmark files were found in the static export |
| Original prototype | SHA-256 still matched the value recorded in section 1.1 |

The outstanding measurement is **peak browser memory during extraction and saving**. Additional browser engines and physical mobile devices also remain unverified. These are limits on the evidence from this run. The follow-up used synthetic archives throughout.

## Milestone 4 · Search, bookmarks and sharing

### 4.1 Why the first large search stalled

The initial worker built its entire in-memory index from the original IndexedDB messages on demand. That avoided writing a second representation, and searching the warm index felt fast. The first browser test with a 105,000-message synthetic TXT file hit its 10-second timeout at 78% progress. The smaller TXT and ZIP cases had passed. We extended the measurement window to see how much work remained. The first query took **11,220 ms**. The next three took **228, 211 and 189 ms**. Extending the timeout provided a measurement but left the underlying wait unchanged.

The expensive part was reading individual records with the complete import metadata to populate a new worker. The viewer already paged its reads, but a global search necessarily inspects a much larger part of the library. We changed the importer to publish compact pages of searchable fields in the same transaction as the messages. Each 2,048-row page stores normalized text, timestamp, sender and a type mask. Sequence numbers are implicit. The worker can now open 52 compact records to index 105,000 ordinary messages. The full original rows remain authoritative for display and copying.

This change consumes more IndexedDB space. The import estimate now budgets more transcript overhead. A failure while saving the new pages aborts the same transaction as the rest of the import. Oversized pages skip persistent indexing. A missing page can always be reconstructed from original records. The bounded worker cache avoids retaining the entire library as the user switches between conversations.

The first optimized browser run measured **515 ms** for the initial query and **212, 230 and 189 ms** for the repeats. A second run measured **676, 211, 280 and 367 ms** in the same order. These are elapsed browser test times including filling the input, the 120 ms debounce and displaying the first page. The benchmark uses short, repetitive synthetic messages. Results can vary with message length, CPU load, browser and storage.

### 4.2 Preserving earlier imports and preventing stale private data

Requiring a full rebuild during the database version change could delay opening a library and fail if little space remained. Dexie version 4 therefore creates the search and bookmark stores without rewriting existing messages. The first search of a legacy conversation builds each missing page. If the derived write cannot fit, the worker can still answer the current query from memory. The first search of an older large import may still incur the slower initial read.

There is a race between reading a page and saving it. A different tab can delete a folder during that interval. The backfill transaction checks the conversation still exists before writing. The bookmark transaction checks the message exists before saving its key. Recursive deletion now removes both kinds of records together with the messages, assets and media. The workspace discards its worker when the set of conversations changes.

The migration regression test starts with the previous schema, inserts a synthetic transcript under a folder, opens it through the new database code and checks the original rows for equality. It compares the newly computed and reloaded pages, checks bookmark add, duplicate add and removal, then deletes the entire subtree. The first version of this test accessed stores as properties of a dynamically opened inspection connection. That connection did not expose them as properties. Looking them up with Dexie's table method fixed the test and allowed all cleanup assertions to run.

### 4.3 Unicode matching and virtual navigation

Case conversion and canonical normalization can change text length. Using a normalized match offset directly in the original message can shift the highlight or split a family emoji. The index uses NFC and lowercasing, while the renderer computes highlight ranges in the original text. It uses grapheme boundaries where available and maps offsets across length changes. Tests cover decomposed accents, Malayalam, Arabic, emoji sequences and punctuation interpreted literally. The trigram buckets can collide, so the worker verifies actual substrings in every candidate block. A 105,000-row comparison checks the result against a simple full scan, including rows on either side of a page boundary.

Virtualization also means a distant result may have no DOM element. Search returns conversation and sequence keys. The viewer first scrolls by estimated row size, fetches the page and refines the position after measurement. The refinement runs once for that target so manually scrolling back through a loaded page does not keep snapping to the hit. The browser test jumps to message 99,999, selects it, goes back to the first message and copies both in transcript order. Filtered searches now check membership in the matching sequence list before highlighting a visible row.

### 4.4 Text-only sharing and clipboard differences

The browser clipboard check initially reported a mismatch even though both messages and their order were correct. Windows returned CRLF separators where the JavaScript string used LF. The test normalizes clipboard line separators for comparison. It leaves stored messages untouched. The share preview uses the actual text payload and only adds parsed senders or timestamps when requested. The receiver test checks that the payload contains exactly one text property. A cancelled native share leaves the clipboard alone. When native sharing is unavailable the action copies the text, with a manual selection path if clipboard access also fails.

### 4.5 Mobile layout and offline behavior

The initial 360-pixel test found no horizontal overflow. A screenshot still showed the gallery labels breaking across several lines because flex items could shrink and the workspace permits long message words to wrap anywhere. The navigation buttons now retain their intrinsic width and keep labels on one line. The narrowest layouts omit the gallery icons and preserve the section names. The browser regression checks the button height in addition to overflow.

The offline test waits for service worker installation, disables networking and reloads. It reopens a saved message, searches an emoji family, uses selection and the share preview, removes the bookmark and checks next and previous matches. The production cache includes the search worker. The test rejects unexpected request paths, query parameters, request bodies and non-local destinations. Physical mobile devices and a real recipient application remain outside this test. See [the Milestone 4 notes](docs/search.md) for reproduction steps and limitations.

## Milestone 5 · Portable backups and incremental imports

### 5.1 Keeping a portable copy separate from browser storage

The archive originally depended on a single browser profile. The message store alone could not reproduce the library because messages refer to attachment indexes, bookmarks use conversation IDs and sequence numbers, and files live in a separate Blob store. Copying every IndexedDB store would also include a disposable search index tied to its current implementation.

The version 1 backup has its own manifest and saves the parent-first folder path, conversations and their metadata, asset records, original file bytes, message pages and bookmark keys. The backup omits generated search pages. When saving a single chat or nested folder the writer selects its ancestors as well as its subtree. This preserves where it belonged without bringing along neighboring private chats. A test selects a chat inside two custom folders and checks that another empty chat appears only at the larger folder scope.

Restoring an old database ID directly could overwrite newer work or attach a bookmark to an unrelated message. The importer builds an old-to-new ID map and keeps only the protected platform IDs fixed. It creates fresh records and resolves name collisions under each parent. The test restores into an already populated database and verifies the original chat and its restored copy have different IDs and their own bookmarks.

### 5.2 Large media, integrity and resource limits

Computing a whole-library digest with a single Web Crypto call would require an equally large input buffer. The writer splits each original into chunks of up to 4 MiB and serializes messages, assets and bookmarks in pages of up to 512 records. Each member receives a SHA-256 digest of its actual bytes. The manifest records the exact lengths, paths and digests. Its own digest covers the original UTF-8 manifest bytes. Stored ZIP members avoid compression expansion during restore. The direct writer waits for each write and closes the destination only after finishing the ZIP. The ordinary download uses browser-managed Blob parts.

A ZIP CRC can be correct after someone repacks altered content. One regression test changes a message while rebuilding a valid ZIP. The SHA-256 comparison rejects it. A second test deliberately recomputes the checksums after adding an invalid attachment reference. Structural validation still rejects it. These two tests exercise different checks. An author who controls the file can also generate a consistent set of new digests. The UI therefore tells users that checksums verify integrity, not authenticity, and warns that the ZIP is unencrypted.

The preview pass follows all references before writing. It checks folder ancestry, message numbering, participants, dates, bookmark order and bounds, asset metadata, file sizes, safe preview headers and the inventory of expected members. Restore rereads the file, compares the manifest digest with the reviewed version and verifies the payloads again. This costs a second read but avoids holding all decoded media until the user confirms.

### 5.3 Rollback after a write has started

A storage estimate can be stale, and a quota error may happen after earlier files have already been written. Ordinary asynchronous ZIP reads and digest promises can also give IndexedDB an opportunity to finish a transaction prematurely. Restore wraps external reads with Dexie's transaction keep-alive mechanism and writes every selected item inside one transaction. Any failed check, quota error or observed cancellation aborts that transaction.

The regression tests reject an obviously insufficient estimate, then inject an actual quota exception at the second file insertion. Additional tests interrupt restore after progress has advanced and cancel a merge after the message write. They compare the table counts with the original library after the failures. A separate multi-chunk test checks that cancelling the file writer calls abort instead of closing a partial output, then compares a complete restored file with an independently calculated Node SHA-256 value.

### 5.4 Repeated messages and stale merge previews

WhatsApp exports have no reliable persistent ID per message. A sender can send the same reply several times within the same displayed minute. A set of sender, time and text keys would discard occurrences. The preview instead compares the longest exact run at the end of the existing transcript and beginning of the incoming one. It uses a prefix table to handle repeated patterns and reads the existing tail in pages. It checks raw header and time fields as well as sender and message body.

Skipping is an explicit choice. The synthetic case ends with two identical replies and the incoming file starts with three. Confirming the two-row overlap appends the third occurrence. A separate one-row overlap stays in the chat when the user accepts the default. Merge also checks the original message count and import history length inside the write transaction. A second preview of the old state is rejected after another merge commits.

The previous search worker assumed a conversation ID always referred to an immutable transcript. Appending could leave the final partial search page and in-memory index stale. Merge now invalidates the affected tail. The workspace refreshes the worker and viewer on an import revision change, and a slow backfill checks the current page boundary before publishing. Message sequence numbers and existing bookmarks stay in place.

### 5.5 Missing attachment recovery

The original message rows contain copies of attachment metadata. Repairing only the gallery could leave the timeline showing a missing-file warning. The importer now offers an opt-in repair when a named missing entry maps to one compatible incoming file without an older naming conflict. It keeps the existing attachment index and writes the Blob only after successful extraction. Loading a timeline page refreshes its referenced assets from the authoritative store. A generic omission marker supplies no identity and cannot be repaired this way.

The browser test starts with a TXT file naming a missing photo, bookmarks the message and imports the overlapping Android ZIP. Both merge checkboxes start unchecked. After explicit confirmation, one overlapping message is skipped, the photo becomes visible, the bookmark still points to the first message and the second message is appended. The source filename, sizes, date order, import boundary, skipped count and number of successful repairs are available in Health.

### 5.6 Browser failures and final verification

The first browser assertion matched both the inline missing-file warning and the similar label in the health report. The test now requests the exact visible warning. The first large restore then exposed a source metadata difference. A standalone TXT import had a transcript property set to JavaScript undefined. JSON omits undefined properties. The importer now records the optional inner transcript path only for ZIP files, allowing the original and restored records to compare directly.

The next fresh-profile test matched the record snapshots but opened Messenger during its final folder check. The test had clicked the first listed platform. It now opens WhatsApp by name, independently of the displayed order. The final run passed after a reload in the second offline profile. The test compares hashes of paged original message fields and attachment references, every stored file, all source records and bookmark sequences. It also checks the restored folder in the interface.

| Check | Recorded result |
| --- | --- |
| Static build and TypeScript | Passed |
| Automated tests | 39 passed, zero failed, cancelled or skipped |
| Prior search, selection, offline and mobile browser checks | Passed with 105,000 synthetic messages |
| Direct single-conversation file writer | 69,389,912 bytes written and verified |
| Three-chat full backup | 69,507,436 bytes, 10,016 messages and 75 files |
| Browser export, verification and restore | 4.462 s, 3.977 s and 5.061 s respectively |
| Fresh offline profile at 360 px | Restore, reload, message and media comparisons, history, bookmark and folder passed |

The direct-write test substituted a real browser-managed temporary file handle for the native picker. Physical mobile hardware, other browser engines and peak memory were not measured. The [backup notes](docs/backup.md) describe limits, reproduction steps and remaining cases where duplicates or missing attachments may be retained.

## Milestone 6 · Production readiness

The starting point was the approved Milestone 5 commit `c4d39f9`. The local and GitHub main branches already pointed to that commit. This pass focused on failure cases, browser coverage and preparing a static build. The [release report](docs/release-readiness.md) records the measurements, reproduction steps and issues that remain open.

### A confirmed deletion could affect a different set of records

**Problem.** Imagine tab A showing a confirmation for a folder and one conversation. In tab B someone moves the conversation out of the folder and another one into it. The count on the confirmation still matches. A second case is a new import into the same conversation while the confirmation is open. The folder still has the same number of children. The amount of data that would be lost has changed.

**Cause.** The database checked the current subtree size against the dialog's saved count. This caught additions and removals that changed the count. It could miss replacements or merges. Recalculating the expected state from a live subscription each time the dialog rendered would also let a change slip through.

**Fix.** The dialog captures the reviewed members when it opens. It stores a deterministic representation of IDs, parent IDs, names, update times and import counts. The write transaction loads current metadata and compares it before removing any rows. A mismatch stops the operation and asks the user to reopen the dialog. The snapshot excludes message bodies, attachment bytes and last-opened time. Merely viewing a conversation should not change what is being deleted.

**Verification.** The new library test changes an ID, a name and an import history separately without changing the count. Each invalidates the original review. Reordering the same rows still succeeds. The database tests also check cleanup of the associated search and bookmark records.

### Two paths into the same parser had different limits

**Problem.** Reading TXT in small chunks kept decoding bounded, but the preview retained parsed rows. A standalone TXT could consume resources beyond the limits already applied to a ZIP transcript. A file selected outside the chooser's suggested extensions could also reach the text path.

**Fix.** Both paths share the 32 MiB and 250,000-message bounds. The worker checks the extension and size before parsing standalone text. Errors now identify the type or size problem. A ZIP larger than 1 GiB gets a separate explanation from a malformed directory. The new tests reject a standalone TXT one byte beyond its limit and a ZIP one byte over the ceiling. The ZIP test ensures no content read is required to decide.

**Remaining risk.** A valid import and a portable backup use different layouts. The backup adds a catalog, hashes, per-chat records and multiple entries for large originals. A chat can exceed the backup format even when the incoming ZIP fits. The import preview warns for at least 900 MiB of original files or 9,000 assets. Merges and large metadata can still exceed limits below those thresholds. Keep independent originals. A single oversized conversation cannot be split by this format.

### Large archive performance needed a browser measurement

**Problem.** Worker time and IndexedDB storage figures did not tell us how much memory the browser occupied while creating and saving Blobs. A small JavaScript heap can coexist with large native buffers and storage processes.

**Method.** A Python runner builds temporary archives in small writes, starts the production browser test and samples its Chrome child processes about ten times a second. It records resident memory and private bytes just before opening the importer and during the run through Health. The runner declines to start below 1,800 MiB of available system memory and requests a stop below 1,200 MiB. Those checks protect the benchmark machine only.

**Result.** The final 1,023 MiB example had 16 synthetic binary originals. All 16 were saved and correctly listed as unsupported for preview. Health recorded no missing, ambiguous or corrupt attachments. The process tree reached 1,827.7 MiB resident and 1,642.6 MiB private during 8.687 seconds of UI time. The app reported 8.09 seconds of processing and about 1,023.1 MiB of storage growth. The 64 and 256 MiB runs reached 653.0 and 938.7 MiB resident. Shared pages and the time between samples limit precision. Dense text, decoding large photos and mobile storage can behave differently. The evidence supports keeping the current limit.

### The static host needed the same protections as the preview

**Problem.** A server-side preview rule alone cannot protect a static export on another host. Next includes inline initialization blocks in the workspace. Broad inline script permission would allow more code than the exported document needs. A hand-maintained list of hashes would break whenever a build changed one of those blocks.

**Fix.** The post-build step computes hashes from the actual workspace HTML and builds both the early policy in the page and the Pages response rules. The loopback server uses the same policy generator. Inline styles remain available for layout. The three data workers cannot issue network requests under their response policies. The service worker needs same-origin access to populate the offline shell. Tests recompute each bootstrap hash, reject broad inline script permissions and check worker rules. Rewriting HTML after the build can still break the hashes.

**Related download risk.** Protecting a short list of executable extensions left other unfamiliar names and misleading direction controls untouched. The download path now cleans control characters, path separators and bidirectional overrides. It adds a protective suffix unless the name ends in a recognized media, text or PDF extension. This affects the suggested filename only. A downloaded attachment still requires the user's trust.

### Updates needed a failure case and a real database upgrade

**Problem.** A working offline reload says little about an interrupted update. Fixed worker filenames can outlive a release in an HTTP cache. Replacing the running application while an import is active could also mix versions.

**Fix and verification.** Worker registration bypasses the update cache. Shell installation requests fresh assets and waits for the complete allowlist. The browser test starts with a seeded version 1 database, checks that the nested record survives opening version 4, and imports a synthetic transcript. A test server then advertises a candidate with one missing asset. It becomes redundant while the active shell stays available. A valid candidate waits for the previous client to close. The next client sees the new cache, reloads offline and can read the Malayalam message. Separate database tests cover the version 2 transcript and version 3 search migration paths.

**Installation limits.** Chrome installed and launched the application using its automation protocol. Edge accepted installation and removal, but standalone launch timed out. A second attempt to open the current page in the installed app did not confirm standalone display. The tab-based tests still passed in Edge. A manual desktop launch remains an open check. No physical phone or OS share picker was used.

### Narrow screens, contrast and unclear recovery guidance

**Problem.** Sidebar users could reach background controls, and closing the drawer could lose keyboard focus. Sender contrast depended on a brightness filter. Some links needed a cue beyond color. A workspace error shown only in the folder listing could disappear while a chat was open. Empty Telegram and Messenger folders also needed a clear distinction between organization and supported imports.

**Fix.** The open drawer makes the main content inert, focuses the close control and returns focus on dismissal when appropriate. Switching to desktop releases the drawer. Explicit dark sender colors, revised alerts and underlined links address contrast and recognition. Workspace errors now remain visible above the active view. Empty states, import prompts and the storage dialog explain supported formats, browser eviction and unencrypted backups. Invalid preference values fall back to supported settings.

**Verification.** The three desktop browsers passed the narrow keyboard and offline checks. Chrome touch emulation covered 320 and 360 px. The accessibility rescan across nine sample screens reported no violations under the selected WCAG A and AA rules. A narrow breadcrumb can still show a partial ancestor while scrolled to the current chat. Manual assistive technology and phone testing remain outstanding.

### Public pages were downloading unnecessary runtime code

**Problem.** The eight publication routes contain static text and normal links. The exported HTML still requested client scripts and preloads on those routes. The home page accounted for 712,825 encoded body bytes on the local measurement.

**Fix.** A build step targets those eight explicit routes and removes their scripts and script preloads. It checks for the main heading and unexpected hidden markup. The workspace retains its runtime. The same measurement fell to 235,731 bytes. Tests check distinct metadata, canonical URLs, internal links and sitemap coverage. Any future interactive publication component must revisit this build step.

**Release boundary.** The production build now requires an HTTPS site origin, bundles workers and generates the static host rules. The test build used a reserved example origin so that no production domain was assumed. The [Cloudflare Pages notes](docs/cloudflare-pages.md) cover host checks and rollback. No public preview or production deployment was made.

## v0.1.0 beta preparation

The approved Milestone 6 baseline was committed and pushed as `bbf5230`. The beta changes described here came afterwards. The [beta report](docs/beta.md) records their scope and the [phone checklist](docs/physical-device-checklist.md) separates physical device work from browser emulation.

### A successful import could produce a backup the old reader would reject

**Failure mechanism.** The input and output were both ZIPs with the same size and entry limits but different contents. One near-limit source contained 16 binary files. PastChats splits the originals into 4 MiB chunks inside a backup and adds JSON pages and a catalog of hashes. The original ZIP occupied 1,073,740,166 bytes. Saving the same records in the backup layout needed 1,073,814,061 bytes. The old limit fell between those sizes. Large entry counts and incremental imports could produce the same failure even when each individual input passed the initial checks.

**Options considered.** A set of separate files would introduce an incomplete-set failure case, require a way to distinguish mismatched parts and complicate phone downloads. Lowering the WhatsApp limit would still miss later merges. Increasing the backup writer limit alone would leave the reader unable to open the result. We kept one portable ZIP and changed both sides of its stored-only path.

**Fix.** The backup reader and writer share a 2 GiB and 32,768-member ceiling. The compressed WhatsApp path keeps its 1 GiB and 10,000-entry checks. Before an import transaction commits, the worker budgets the actual resulting conversation. It accounts for chunk boundaries, the manifest, ancestor folders, the maximum possible bookmarks, message and asset pages, later changes to preview status and ZIP headers. It uses the same page serializers as the writer. It compares against JSON member limits as well as the total size. The planner never loads the previous media binaries to count them.

**A merge-specific detail.** A conversation with 511 rows occupies a partial 512-row backup page. Adding two more rows fills that existing page and starts a second one. Budgeting the incoming transcript in isolation would miss the combined page size. The worker reads the old rows in page order and appends the correct slice of new rows for each check. It uses the state after overlap choices and attachment recovery. If any check fails, the transaction rolls back its pending attachment writes, search index changes and metadata updates together. Tests cover a page crossing, bookmark retention and cancellation of an over-budget merge.

**Browser reproduction.** The first near-limit run reached a verified backup. A test assertion expected the file count beside the message count, but the actual dialog included a bookmark count and displayed files on the next line. The assertion was corrected to check the real summary. The complete repeat run imported, exported, verified and restored a second copy. Export took 19.053 seconds, verification 11.628 seconds and restore 23.688 seconds. The largest sampled process-tree resident total was 1,765.5 MiB. The pre-import guidance now distinguishes disk limits from memory use and suggests a smaller export without media on constrained devices.

**Remaining limits.** A full library can exceed the size of any single backup. Use smaller scopes. Pre-beta conversations that already exceed the new limits need their original exports. The guard cannot reserve physical disk space, prevent browser eviction or ensure a device can complete a download. The beta retains the original ZIP layout, although older builds may reject the new larger files.

### Privacy wording needed to account for the browser and operating system

**Problem.** A claim that conversations always stay on one device overlooked intentional sharing, clipboard synchronization and downloads into synced folders. Users could also interpret the word private as a separate lock on their local profile. Loading the application and receiving updates necessarily involve requests to the host.

**Correction.** The public text now describes local processing and distinguishes the host's page requests from chat data. It explains that anyone with profile access may see the library, exported files are unencrypted and clipboard or share destinations can move data. The workspace and sharing dialog carry corresponding guidance. The browser checks monitored application requests during import, search, bookmarks and offline use. They cannot observe every browser extension or operating system service.

### A preview URL was not sufficient for private testing

**Problem.** Cloudflare Pages previews can be accessible to anyone with the URL. A robots directive only directs crawlers. A new preview hostname also creates a different browser storage origin, which would invalidate an update test.

**Fix.** The staging build makes a fresh local copy with its own Wrangler settings, global indexing restrictions, a disallowing robots file and no sitemap. The normal production export remains separate. Loopback tests confirmed that the staging workspace still loaded offline and persisted a bookmark in Chrome, Firefox and Edge. The hosting procedure requires an explicitly protected preview and stable branch alias for future tests. No Cloudflare project, access policy or public preview was created.

## v0.1.0-beta.1 · GitHub tag and Cloudflare Pages checks

### Publishing the approved source

The pre-commit checks passed all 47 tests with zero skips. TypeScript and Git whitespace checks passed. The remote main branch still pointed to Milestone 6, and the beta tag was available. We committed the approved beta files as [`8e2c350`](https://github.com/Jineshraj/PastChats/commit/8e2c3503eea6e26610d99a477d91beb5a1877da8) and created the annotated [`v0.1.0-beta.1` tag](https://github.com/Jineshraj/PastChats/tree/v0.1.0-beta.1). One atomic push published both references. We checked that GitHub's main branch and the commit referenced by the tag matched. This published source code only. No website was deployed.

### Why the first routing check failed

The repository's loopback preview redirected `/app` to `/app/` but served `/app/index.html` directly with status 200. The test expected both aliases to redirect. The same discrepancy appeared for the production and staging copies. The document still carried the workspace security headers, and offline reload and search passed.

We installed Wrangler 4.172.1 in the ignored local tooling cache and repeated the checks with Cloudflare's Pages emulator. It applied Pages routing and the exported `_headers` file to each build. Both aliases returned HTTP 308 followed by HTTP 200 at `/app/`. The difference came from the local servers' handling of directory indexes. No application code, redirect rule or release tag was changed.

### What passed in the Pages emulator

| Check | Result on the local artifacts |
| --- | --- |
| Public routes | The home page, guide index, three platform pages and three individual guides returned 200. A missing page, a missing worker and a direct request for `/_headers` returned 404. |
| Workspace | The final document matched the generated Content Security Policy including the exact inline script hashes. Checks also covered no-cache, noindex, denied framing, nosniff and no-referrer. |
| Workers and manifest | The importer, search and backup workers returned JavaScript with connections blocked. The service worker allowed same-origin connections. Worker responses required revalidation. The manifest had the expected content type. |
| Indexing | The production sitemap returned 200. The staging sitemap returned 404 and the staging responses checked carried noindex. These instructions to crawlers cannot keep a preview private. |
| Offline use | In a temporary Chrome profile for each build, the test waited for service worker control, imported the synthetic Android transcript, disabled networking, reloaded the chat and found **നമസ്കാരം** through search. |

### Where private staging stopped

Wrangler reported no authenticated session and the dashboard displayed the Cloudflare sign-in page. We paused for the account owner to sign in. No project was provisioned, no Access policy was applied and no application files were uploaded. The emulator results do not establish that a live host denies anonymous requests.

After sign-in, follow the [private staging procedure](docs/cloudflare-pages.md). Protect the preview before uploading PastChats. Verify that a fresh signed-out profile cannot fetch the application or its workers from either the branch alias or the unique deployment URL. Check that the production hostname exposes no app. Repeat routing, headers, offline reload and update checks in an authorized profile on the same staging origin. The [physical Android and iPhone checks](docs/physical-device-checklist.md) and manual Edge standalone launch remain pending.

## v0.1.0-beta.1 · Unlisted public Cloudflare Pages beta

### Change of hosting plan

The signed-in account had no existing Pages projects. Cloudflare offered Zero Trust Free but the checkout did not offer the requested payment method. The project owner chose an unlisted public beta instead. We left checkout without activating Zero Trust or entering payment details. This supersedes the private staging steps above. No Access policy restricts the beta. Anyone with the address can open it. The address is deliberately omitted from repository documentation.

### Making the public beta eligible for noindex

The earlier staging package blocked every crawler in robots.txt. A crawler that respects the block may never see a page's noindex directive and can still list a URL discovered elsewhere. The new `npm run build:beta` command allows crawlers to read the instructions. The packaged site sends `X-Robots-Tag: noindex, nofollow, noarchive` globally, includes noindex metadata on every HTML document and omits the sitemap. The workspace already had a noindex tag, so its HTML and the corresponding offline cache version stayed consistent. The private staging and ordinary production build options remain separate.

### Packaging and deployment

We used Pages Direct Upload for a dedicated project with a randomized hostname. No repository integration, custom domain or automatic deployment was added. The build used the assigned HTTPS origin for canonical links. The local package check initially rejected Next.js nested route metadata and WOFF font files. We inspected those generated paths and included them in the static asset checks. The final ZIP contained 83 static files, including 12 HTML documents with noindex metadata. It contained no chat fixtures or source tree. The dashboard confirmed that all 83 files were uploaded and the deployment succeeded. The application code and original annotated tag stayed unchanged.

### Live checks

All 47 Node tests and the TypeScript check passed. A signed-out HTTPS check found all eight public routes and the workspace accessible. Both `/app` and `/app/index.html` redirected with HTTP 308 to `/app/`. The served workspace matched the packaged HTML byte for byte. We checked the generated CSP, worker connection rules, manifest type, cache control, denied framing, content sniffing protection and referrer policy. Requests for the sitemap, missing routes, a missing worker and the raw header configuration returned 404.

The stable and deployment-specific hostnames both returned noindex headers on sampled pages, scripts and images. In a clean Chrome profile we imported the synthetic Android transcript, went offline, reloaded the workspace and found the Malayalam message with local search. Search engines must honor the directives for exclusion to work. This is a public beta without a login. Physical phone testing and a later live update on the same origin remain pending.

## Beta usability pass — reading, import and sharing

### Native share errors and privacy

The earlier share helper could fall back when the browser did not expose Web Share. A browser could still expose the API and reject the call. A thrown capability check bypassed the error handling, and the previous cancellation test relied on the error being an instance of the same window's DOMException. We reproduced these branches with synthetic errors. We did not identify a specific phone or receiving app as the cause.

The confirmation button now invokes the native picker during the user's click with a single text field. The preview shows what will be handed off, including sender and timestamp only when requested. An AbortError stops the operation without copying. Some browsers use the same error for a missing target, so Copy remains available. Other unsupported or rejected calls try the clipboard after the preview warns about clipboard access and syncing. If that fails, PastChats keeps the preview accessible, selects the text and offers a fresh Copy gesture or Select all. Direct copying uses the same manual recovery path. The operating system and receiving app control what happens after a handoff.

### Reducing decisions on the import and library screens

The original dialog exposed file rules, multiple configuration options, preview content and destination controls at once. The initial screen now prioritizes choosing a WhatsApp export. Size and memory guidance stays visible. A disclosure contains the full limits, and the file becomes a compact replacement control after selection. Summary counts, range, destination, storage checks and warnings remain visible. Samples and participant names can be expanded. Ambiguous date order opens the date controls automatically and blocks saving until resolved. Merge decisions still require review.

We grouped creation actions under New and moved row operations behind an ellipsis. The expanded sidebar provides the main import and backup actions. Compact layouts retain direct entry points. Telegram and Messenger imports are marked coming soon, while existing folders remain navigable. During mobile review the auto-scrolling breadcrumb clipped the first part of the path. On narrow screens it now shows the current location and a labelled parent arrow. The desktop path remains intact.

The old message controls competed for space with timestamps and sender names. A shared dialog now renders as a small anchored menu on desktop and a bottom sheet on phones. This keeps it outside the clipping region of a virtualized row and provides keyboard dismissal. Selection squares appear after selection starts. Saved bookmarks remain visible. The initial browser checks had to be updated to open the appropriate menus before interacting with those commands.

### Keeping a place in a variable-height chat

Focus mode hides navigation while retaining the conversation name, sizing controls, message actions and a visible exit. Escape leaves focus when a dialog is not open. The text size defaults to 15 pixels, ranges from 13 to 24 and can be reset with Aa. Import notes remain in Health. The inline warning is reserved for unrecognized entries so an ordinary multiline message no longer produces a zero-count warning while reading.

Storing an absolute scroll distance would depend on the width, font size and heights of unloaded messages. The viewer saves the first visible sequence and its offset under the opaque conversation ID. Writes are debounced and flushed when the page hides or the timeline closes. Search and bookmark jumps take precedence. Stale positions are removed when library entries disappear. Storage errors are tolerated. Preferences remain local to this browser and origin, outside portable backups.

A synthetic 3,400-message conversation with varying lengths of Malayalam text exposed a two-row drift on offline reload. The first alignment ran before all row heights had settled. The viewer now checks the saved row after measurement, stops after two stable frames or a bounded number of retries, and yields to wheel, touch or keyboard input. Layout changes and late media sizing can still affect the exact pixel at the top of the screen.

### Local checks before the beta update

The optimized unlisted build, all 48 Node tests and TypeScript checks passed. Chrome's automated accessibility checks reported no violations on the ten sampled screens and dialog states. Chrome, Edge and Firefox passed import, narrow layout, offline reload, bookmark and Unicode search checks. The PWA test kept the older cache through a broken update, let a valid update activate after tab closure and retained a nested conversation during the v1 to v4 database upgrade.

The search suite used 105,000 synthetic messages and tested selecting distant rows, transcript order, actual clipboard writes, preview options, offline search and touch layouts at 320 and 360 pixels. The backup regression restored a 69,507,436-byte ZIP offline and checked media hashes, merge behavior and bookmarks. The reading and sharing test passed four times after the alignment fix. It covered a second conversation, reload offline, resizing, focus, date ambiguity, cancellation, blocked sharing, blocked clipboard access and touch actions. Browser tests substituted a test receiver for the operating system share target. End-to-end native sharing and physical Android and iPhone checks remain open.

To repeat the reading check, prepare the browser tools described in docs/search.md, build the unlisted beta with the configured SITE_URL, then run `node tests/reading-browser.mjs`. The test starts its own loopback preview and uses synthetic data. Setting SNAPSHOTS=1 writes optional screenshots under the ignored local cache.

### Updating the existing Cloudflare beta

Only the checked static build went to the existing Pages project. The package contained 83 static files, including 12 HTML documents with noindex metadata, and omitted the sitemap. Pages reported 83 of 83 files uploaded and confirmed deployment. This kept the same browser origin for existing libraries. The beta remains publicly accessible to anyone with the URL.

After deployment the signed-out route check matched the served workspace HTML byte for byte to the tested package. The landing pages, guides, workspace, manifest and workers responded successfully. Both workspace aliases redirected to /app/. Missing resources, the sitemap and the raw headers file returned 404. The noindex, cache and security header checks passed. A fresh Chrome session imported a synthetic Android chat locally, went offline, reloaded and found the Malayalam text without unexpected requests. Older open tabs can keep the previous service worker active. Close all PastChats tabs and installed app windows before reopening. Clearing site data can erase the local library.

## Telegram Desktop support · local build awaiting approval

### Source control checkpoint

Reviewed the seven remaining Cloudflare packaging and documentation files separately from the approved UI refinement. The Cloudflare commit was `c84cabb` and its parent was the UI commit `bda7e68`. Pushed both to GitHub main. The remote main reference matched the full local commit ID and Git reported an empty working tree before Telegram work began. This Pages project uses Direct Upload, so pushing those commits did not publish another site build.

### Distinguishing the two export formats

The worker originally looked for a WhatsApp TXT candidate in every ZIP. A Telegram Desktop account export can include chat documents ending in TXT, and the WhatsApp importer keeps unlinked files. Running that logic on a full Telegram export could have imported unrelated material. We separated the ZIP directory checks and the per-file integrity and media header checks from WhatsApp transcript selection. The worker now looks for a single result.json, including inside a containing folder. A standalone JSON file follows the same parser. A malformed Telegram document does not silently fall through to the WhatsApp importer.

A document shared in WhatsApp can itself be called result.json. In the presence of both that file and a recognizable WhatsApp transcript name, the dialog asks which application created the ZIP. It explains why choosing WhatsApp retains other files. We exercised the compiled worker with both signatures in one synthetic ZIP. Choosing Telegram reported no unlinked material. Choosing WhatsApp found the intended one-message TXT. Choosing another file clears the previous format decision. Duplicate result.json entries are rejected on the Telegram path.

### Full exports and selection privacy

We checked the [Telegram Desktop schema](https://core.telegram.org/import-export) for the single-chat object, chats.list and left_chats.list. The worker decodes the bounded JSON in memory. The user interface initially receives just names and counts for a collection. A new picker starts with no selections. It disables empty chats and supports filtering, pages of 50 rows and selection across pages. A single conversation skips this step. After preview, users can change the selection and recover from an invalid choice before any database write.

The Telegram mapper selects message fields explicitly. Top-level personal details, account contacts, sessions and profile pictures are not copied to the library. The selection test included distinct markers in the account data, an unselected conversation and an unrelated document that resembled WhatsApp text. It checked stored records, file counts and original image bytes after import. No account or unselected marker appeared in the saved records.

Telegram uses paths relative to the transcript. Basename fallback could associate a picture with an identically named file in another chat. The mapper now uses exact normalized relative paths, checks for unsafe paths, and avoids account directories. Only referenced files are extracted during save. Missing data stays visible when importing JSON alone. Unsupported media can still be downloaded. Omitted paths, unknown paths, duplicate paths and corrupt members use the existing health states. Asset data is read one member at a time within the existing ZIP bounds.

### Message representation and restore

Telegram can provide plain text and a second representation split into entities. Combining them would double the message. We preserve one string for search, copy and text-only sharing. Recognized formatting uses optional ranges over that string, rendered with React text nodes. Link targets go to the copy-only link gallery. Search highlighting takes priority over styles. Reply lookup is scoped to the selected chat and resolves unique message IDs only. An absent or ambiguous parent produces a numbered reference and a warning. Service messages retain readable actions and actor details.

Dates retain the source timestamp text and follow the existing timezone-independent wall-clock convention. Unix seconds provide a UTC fallback. An unparseable date stays visible as an unrecognized row. A selected chat without a usable date blocks confirmation. The message sequence stays in export order, including repeated messages. The optional Telegram fields travel through portable backup version 1. Restore validates the new metadata, including bounded, ordered formatting ranges. No new database stores or migration were needed.

The original save function accepted only WhatsApp folders. We retained that default for WhatsApp and enforced a Telegram-only destination for Telegram batches. A parent Dexie transaction now wraps the selected saves. Every chat still passes its own portable capacity check. Tests injected a quota error while reading a later chat and aborted another import during the second chat. Both checks found the same table counts as before the attempt. A separate round trip restored a nested two-chat folder, four files, formatted message metadata, reply context and a bookmark.

### Browser review and test results

The first 320-pixel screenshots showed singular counts using plural wording and a collection preview advertising message samples it did not contain. We corrected the labels and limited the initial participant list to 100 names with a Show more control. A 55-chat synthetic account also exercised filtering beyond the first page and cancellation after preview. Synthetic fixtures are generated in memory. No personal Telegram account, conversation or media was used.

- The local optimized staging build, TypeScript checks and all 54 Node tests passed with zero skips. A separate timed run parsed and normalized 100,000 synthetic Telegram messages in 574 ms. This measurement excludes database writes, media extraction and rendering.
- Chrome 159, Firefox 161 and Edge 159 passed the mixed-library checks. These included WhatsApp TXT and ZIP import followed by Telegram JSON, multi-chat ZIP selection, formatted Malayalam, service text, reply display, local image decoding, links, search and bookmarking. With the loopback server stopped the workspace reloaded and a saved message opened. The request checks found no unexpected destinations. Chrome's automated accessibility checks found no violations across 14 sampled screens and dialog states.
- The existing 105,000-message search test, touch layouts, reading position, text sharing fallback, incremental WhatsApp merge, offline backup restore and media hash checks passed. The large regression backup was 69,507,436 bytes. The database migration and failed and successful service worker update tests also passed.

### Known limits and release boundary

The importer reads bounded JSON in a worker, so a large parsed document can still use much more memory than its file size. The 32 MiB transcript and 250,000-message limits apply to the whole export before selection. ZIP safety limits remain in place. Reimport creates new Telegram conversations. HTML, Telegram incremental merges, interactive objects, full edit histories and exact reproduction of every entity or codec are outside this pass. The [Telegram guide and compatibility notes](docs/telegram-import.md) document these limits. Physical phones and user-owned exports remain unverified. The Telegram build is local and pending approval. No deployment or Messenger implementation was performed.

## Telegram release and Facebook Messenger JSON support

### Approved Telegram release

Committed the approved Telegram implementation as [0ab3298](https://github.com/Jineshraj/PastChats/commit/0ab3298f125b66efa7ff074ce69b9e450d77d91b) with the requested subject. The GitHub main reference matched the full local commit ID after the push. Git reported a clean working tree. The beta was built from that revision before any Messenger changes.

The local beta package passed the static file checks with 83 files, 12 noindex HTML documents, no sitemap and the expected workspace HTML. The Chrome checks covered WhatsApp, Telegram, offline reload and mobile layout before upload. Cloudflare's narrow dashboard had hidden Create deployment under More actions. We opened that menu, verified the existing beta project and used Direct Upload. Pages confirmed all 83 files including the headers file, followed by deployment success.

The live route checks followed the redirects to /app/, matched the workspace HTML to the local package and checked the security headers, worker connection policies, cache control, manifest type and indexing directives. The sitemap and missing resources returned 404. A new browser profile imported synthetic WhatsApp text, reloaded offline and searched for Malayalam. Still offline, it imported one conversation from a Telegram ZIP, decoded a local image, saved a bookmark, reloaded and opened Links. There were no unexpected requests. The stable unlisted site remains publicly reachable. Close all workspace tabs and installed windows before reopening to activate an update. Clearing site data risks losing the library.

### Messenger format detection and selection

The previous worker assumed a single input file and treated standalone JSON as Telegram. A Messenger download can split one thread into message_1.json and higher numbered parts. Each thread directory can start over at part one. We extended the local file picker and worker request to carry multiple numbered JSON files from one thread. Non-numbered files must be selected individually. For ZIPs the parser recognizes numbered transcripts, groups files by directory and gives the standard chat locations priority over similarly named account files. Conflicting platform signatures prompt for a format. The importer does not send chat data to a server.

We moved the bounded UTF-8 JSON decoder and selection logic into a shared module. The worker applies the 32 MiB JSON limit and the structural complexity budget across the entire batch, preventing a split export from multiplying those limits. It checks the 250,000-message limit before selection and applies existing ZIP directory, expansion, entry, extraction, CRC and per-file limits. The same conversation picker, storage estimate, portable backup budget and outer transaction now serve both structured formats. WhatsApp keeps its existing text parser and merge path.

A full export can include profile records, account history and unrelated messages. Only recognized chat parts are decoded. Only explicitly selected threads are normalized and saved. Attachments resolve within the selected thread, with a narrow exception for a shared sticker directory. No basename fallback or remote loading is used. Missing media stays visible when importing JSON alone. Tests used same-named photos in different threads, a foreign thread path, an unsafe parent path, an external URL and unrelated account files, including a misleading message_1.json. The resulting library contained only the selected data.

### Ordering, participants, reactions and encoding

Sorting part names as strings would place part ten before part two. Concatenating the export in file selection order would also scramble history. We check numeric part identities, reject duplicates and conflicting threads, warn about detectable gaps and order messages by UTC milliseconds. Equal timestamps and repeated content are retained. Rows without a usable date are flagged and placed at the end. A conversation without any usable timestamp is rejected. A final missing part cannot be inferred from numbering alone.

The original backup validator rebuilt the participant list from senders. That would reject a Messenger thread containing somebody who had never spoken. The summary now retains the explicit Messenger roster. Restore validates the roster and combines it with actual senders when checking the participant set. Reaction pairs are validated separately and displayed below the message with an expandable actor list. The normal message body remains available for text-only copy and sharing. System events, membership changes, calls and unsent markers use the existing read-only timeline.

Some older JSON files represent each UTF-8 byte as a separate Latin-1 character. Reinterpreting whole strings would damage valid Unicode next to those bytes. The repair function considers complete candidate sequences, uses strict decoding and leaves invalid runs untouched. The preview offers an original-text option whenever a possible repair is detected. This is heuristic. Users should compare the preview with the original before saving. We preserved custom conversation names across preview changes.

### Review findings

The first phone-size preview showed one long transcript path alongside totals from multiple conversations. The batch preview now identifies the number of conversations instead, while Health retains the individual transcript location. Collections with possible encoding errors also show short message samples. We restricted WhatsApp-specific attachment marker removal to WhatsApp conversations so literal text in the other two formats is left intact.

The [Messenger guide](docs/messenger-import.md) covers the supported layouts, UTC dates, storage risks, missing parts and encoding choices. The Meta help site blocked direct automated retrieval, so the guide flags variations in menu labels. We used public layout examples and synthetic exports for compatibility checks. No personal Facebook account was accessed.

### Compatibility checks and stopping point

The optimized local staging build, TypeScript check and all 60 automated tests passed with no skips. The six Messenger cases use synthetic exports. They cover shuffled numbered parts, gaps through part ten, conflicting identities, repeated rows, mixed Unicode and legacy bytes, reactions, malformed input and media path boundaries. Storage tests checked rollback after a quota failure, preservation of earlier conversations and portable restore of participants, reactions, bookmarks and image bytes.

Chrome 159, Firefox 161 and Edge 159 passed the mixed-library checks. We imported WhatsApp text and a ZIP with an image, a standalone Telegram chat and a selection from a Telegram collection. For Messenger we tried single and multipart JSON, compared the original text option and selected two of three ZIP threads. We checked reaction details, an inline photo, the document gallery, search and bookmarks. We stopped the local server and reloaded offline. Saved data remained available and the test reported no unexpected requests.

A final preview test failed when it read both paragraphs as one string. The browser returned “1 linkEstimated space” because textContent concatenated the counts and storage estimate. We scoped the assertion to the first paragraph and checked the entire summary, including the singular link label. The Chrome rerun passed. The accessibility scan reported no violations across 17 sampled pages and workspace states. We also reviewed the narrow layout at 320 CSS pixels.

Measurements from individual local runs with synthetic data are useful for comparison, but vary by machine.

- Decoding and normalizing 100,000 Messenger messages took 1,216 ms, excluding media extraction and database writes.
- Four searches over 105,000 WhatsApp messages took 405, 177, 178 and 178 ms. The regression checks also covered filters, scoped search, long jumps, reading position, focus mode, text size and the sharing fallback.
- The large portable backup measured 69,507,435 bytes. Export took 3,375 ms, verification 2,936 ms and restore 4,549 ms. Media hashes and bookmarks survived. The offline, merge and PWA tests also passed, including database migration from version 1 to 4, recovery from a broken update and activation after closing older tabs.

Messenger remains local and pending approval. Testing used synthetic data and desktop browsers with narrow viewports. Physical phones and a real personal export remain unverified. Messenger dates display in UTC. Reimporting creates separate conversations. HTML exports, separate encrypted storage downloads and split ZIP volumes are unsupported. Only the approved Telegram revision was pushed and deployed. No Instagram work was started.

## Messenger beta deployment and Instagram DM support

### Approved Messenger release

Committed the reviewed Messenger changes as [cf732e7](https://github.com/Jineshraj/PastChats/commit/cf732e7811f58199a2f939fc3c4659c157f79f0f) with the subject `feat: add Facebook Messenger archive support`. The remote main reference matched the local commit and the working tree was clean. The unlisted beta build and local Chrome regression checks completed before any Instagram changes. The package contained 83 static files including the headers file, 12 noindex HTML documents and no sitemap. Cloudflare Pages reported 83 of 83 files uploaded and confirmed deployment to the [existing beta](https://pastchats-beta-e7wic9tkwx.pages.dev/app/).

The live workspace HTML matched the packaged document. All eight public pages loaded. Both alternate app URLs redirected to /app/. The release check verified the indexing directives, worker and workspace content policies, cache headers and manifest type. The sitemap and nonexistent resources returned 404. The site is still publicly reachable by URL. Indexing directives do not restrict access.

In a clean Chrome profile we imported synthetic WhatsApp text, reloaded offline and searched for Malayalam. With networking still disabled we tested a Telegram ZIP selection, image decoding, links and bookmark persistence. The first Messenger check timed out after closing the preview. The shared test used Puppeteer's hidden option while the live check used Playwright, which waited for the closed dialog to become visible. We translated the wait to Playwright's hidden state in the local release checker and repeated the full run. Messenger JSON, loose parts, text repair, selective ZIP import, photo, document, reaction, search and bookmark checks passed. An offline reload retained the Messenger conversation and its bookmark. No unexpected requests were observed.

### Instagram format and data boundaries

The previous detector treated numbered message JSON as Messenger and skipped Instagram directories. Both products can export the same filenames, participant structure and millisecond timestamps. We moved the shared parser to `src/core/parsers/meta.ts`. It uses named activity paths, archive wrappers and local media references as hints. Shared URLs and message text do not determine the platform. If there is insufficient information, the importer asks which app created the export. It passes all the original File objects back to the new worker, including later parts. In a mixed ZIP, explicitly identified Facebook threads stay out of an Instagram selection and vice versa.

A single chat can span multiple numbered JSON files. The parser checks thread identity and numeric part numbers, flags gaps, sorts by timestamp and retains identical repeated messages. Each ZIP directory has a separate part sequence. Selection happens before extracting media. The worker only resolves supported references in the selected thread or shared sticker folder. It preserves shared captions and links locally. Files from unselected threads, unrelated account categories and network URLs are excluded from media extraction. The tests cover duplicate part numbers, conflicting paths, cross-thread references and a same-name image in another chat.

The worker continues to enforce the aggregate 32 MiB JSON limit, 250,000 messages, structural limits, existing ZIP protections, storage checks and portable backup budgets. Saving a selection uses the existing atomic transaction. The backup reader now accepts an Instagram participant roster, including people who never sent a message. We verified a portable restore against the original image bytes, reaction actor, bookmark and epoch timestamp.

### Existing libraries and timezones

Adding Instagram to the platform list alone only created the folder in new databases. A serialized transaction on database open now adds missing platform roots. It leaves existing folder rows and conversation IDs intact. A version 4 test opened a three-platform library twice and verified that the fourth root appeared exactly once. The migration browser check retained a nested conversation from version 1. No database version change or new dependency was required.

Using a fixed UTC day separator would split some Instagram conversations at the wrong local time. We keep the original epoch milliseconds in storage, backups and search indexes. Preview, health, timeline, results and copied timestamps use the viewing device's local timezone. The timeline reads one previous row at a page boundary so the virtualized view can locate the correct date separator. Calendar filters compute each local midnight independently. Tests exercised 23-hour and 25-hour days in New York, a half-hour offset in India and unchanged results for other platforms. Chrome also jumped to the first message on the second local day of a conversation crossing the spring clock change.

### Local build, regression results and limitations

- The optimized static build generated the Instagram page and export guide. An earlier sitemap assertion still expected eight public routes. We expanded the test to cover all ten, including their metadata, links, canonical URLs and script removal. All 65 tests passed with no skips. TypeScript passed.
- The first 320-pixel browser run tried to click the hidden desktop import button. We changed the test to open the mobile sidebar before each file choice. Chrome 159, Firefox 161 and Edge 159 then passed the four-platform checks, including Instagram app selection, single and multipart JSON, ZIP selection, local timestamps, calendar navigation, image and link galleries, Unicode search, bookmarking and offline reload with the preview server stopped. Chrome reported no accessibility violations in 23 sampled page and workspace states. We reviewed the narrow choice, preview and viewer screenshots.
- The Chrome regression run searched 105,000 synthetic WhatsApp messages in 332, 169, 163 and 146 ms for four queries. Scope, filters, long jumps, focus mode, text resizing, reading position, mobile actions, sharing fallback and offline checks passed.
- A 69,507,435-byte portable backup took 1,821 ms to export, 2,429 ms to verify and 3,465 ms to restore in one local run. Media hashes, merge behavior and bookmarks passed. A failed PWA update retained the active cache. A valid update waited for the old tabs to close and reopened offline with saved data. These timings depend on the device.
- The [Instagram guide](docs/instagram-import.md) and [physical device checklist](docs/physical-device-checklist.md) document usage and follow-up checks. The tests used synthetic files and desktop browsers with narrow viewports. Real personal exports and physical phones remain unverified. Older flat messages.json arrays, HTML downloads, encrypted files and split ZIP volumes are unsupported. A missing final part cannot be inferred. Standalone JSON cannot supply missing media. Reimporting creates new copies.

Only the approved Messenger build was pushed and deployed. Instagram remains local pending approval.

## Instagram release approval and final beta preparation

Instagram was approved for the existing unlisted beta. The earlier stopping point described the pre-approval build. The [compatibility table and tester instructions](docs/beta.md) now cover all four platforms. The installable app still described a WhatsApp-only library, some beta notes omitted Instagram and the WhatsApp guide did not explain importing. We corrected the manifest, landing page, platform descriptions and export guides. They distinguish standalone transcripts from ZIPs containing media, explain unsupported exports and describe date handling. Restoring a PastChats file uses Backup & storage. No new archive features or runtime dependencies were added.

The unlisted release package contained 91 files and 14 HTML documents. Checks verified the noindex directives and absence of a sitemap. The reference build still generates the future public sitemap separately. The beta package keeps crawler access to the exclusion directives. It remains accessible to anyone who knows the address.

The 65 automated tests passed without skips. TypeScript, the optimized build, Chrome offline checks and the sampled accessibility scan passed. We reviewed the updated landing page at 320 CSS pixels. The new [four-platform release check](tests/beta-browser.mjs) ran on the packaged build in isolated profiles. It saved WhatsApp TXT, Telegram JSON and both Meta multipart JSON examples offline. Another profile imported a ZIP per platform, selected conversations, decoded inline images, opened galleries, searched and bookmarked. A third empty profile verified and restored the downloaded full library offline. All 22 messages, ten original media or document files, import histories and four bookmarks matched after reload. The check compared message and file hashes and repeated gallery, search and bookmark checks in each restored chat. No unexpected requests were observed.

These are synthetic desktop checks. Physical Android and iPhone testing, native sharing targets, real export variations and the final launch origin still require review. Keep the original beta profile and private backup if the origin changes. A different domain has a separate library. Public indexing remains out of scope for this release.

## Folder import visibility and icon correction

The desktop layout hid the main import action whenever the sidebar was expanded. This reduced duplication on the library home screen but left an open folder with only New beside its title. The sidebar could already default to a compatible folder. The folder view gave no indication of that behavior. The old Upload icon also pointed away from the tray and suggested sending data elsewhere.

Platform folders and custom subfolders now show **Import here** beside **New**. The sidebar keeps its general **Import chat** action. Both entry points and the file chooser use Lucide’s inward-pointing Import icon. The folder action captures the open folder ID and shows its path before file selection. Matching exports default to that folder. If the selected export belongs to another platform or the folder becomes unavailable, the user must choose a valid destination before saving a new chat. This avoids silently writing to another platform’s root. The general import action keeps its previous automatic destination behavior.

The local production build, TypeScript and 65 automated tests passed. In isolated Chrome profiles we created nested folders, imported synthetic WhatsApp TXT, Telegram JSON, Messenger multipart JSON and an Instagram ZIP offline, and reopened the folders after reload. We tested desktop layouts with the sidebar open and collapsed, plus 360 and 320 CSS pixel widths. A Telegram file chosen from a WhatsApp folder left the save action disabled pending a valid destination. The backup regression also checked the folder path before import, then reopened the restored folder and tapped Import here on a narrow screen. The first test attempt retained a button locator tied to the old profile. Resolving it from the active page fixed the test. These checks used simulated mobile widths. The change is local pending release approval.

## Importing into an empty conversation

### Why the folder fix missed this screen

Creating a conversation opens a separate empty state with a message count of zero. The folder toolbar disappears there. The previous fix added **Import here** only to the folder toolbar. WhatsApp users had to open the general importer and locate their entry in the merge list. Telegram, Messenger and Instagram imports created new entries even when the user had already chosen a name and folder.

### What changed

The empty state now shows **Import chat** below **No messages yet**. The dialog keeps the chosen entry and displays its full path during file selection and preview. The user can still change the file, adjust WhatsApp date order and review applicable text encoding options. The destination and name stay fixed. A mismatched platform blocks saving. When the source format is ambiguous, the user must confirm the matching platform. A multi-chat export allows a single selection here. The general importer still allows multiple selections.

The worker passes the existing conversation ID into the IndexedDB write transaction. Before saving any content, the transaction reads the current record and checks its platform, name, parent folder, summary and import history. A rename, move, deletion or competing import stops the save. The importer keeps the existing ID, creation time and favorite status and adds the new provenance, messages, media and search index using the existing import pipeline. There is no database migration.

### Tests and release checks

The first storage test reused a worker after a cancellation test had aborted it. Moving the new cases into a separate test with a fresh worker and initializing the real schema in fake IndexedDB fixed the test setup. The worker rejected stale destinations, repeated saves and multiple selected chats. The successful case retained the favorite flag, creation time and source file history.

The optimized beta build, TypeScript and 66 automated tests passed. The Chrome regression suite covered offline use, ordinary imports, search, media, bookmarks, merging, backup and restore. The sampled accessibility checks reported no violations. [The new browser test](tests/empty-conversation-browser.mjs) used a fresh profile and synthetic data. After caching the staged app it went offline, created two levels of folders per platform, created a named conversation and imported WhatsApp TXT, Telegram ZIP, Messenger numbered JSON parts and Instagram ZIP. It checked the original ID, name, folder and single entry after reload. The test also covered cancellation after a mismatched export and changing a single selection. The viewport widths were 1280, 375, 360 and 320 CSS pixels respectively. Physical phones remain untested.

The first two deployment attempts timed out at file selection. Cloudflare showed an empty upload form and a disabled deploy button after both attempts.

After reopening the upload form, Cloudflare accepted all 91 static files including the headers configuration and confirmed deployment to the existing unlisted beta. A fresh Chrome profile loaded the live build and repeated all four offline imports with the same identity and folder checks. All four passed. Route, security header and indexing checks passed, including the workspace redirects and the expected missing sitemap. Existing installations may need all PastChats tabs and app windows closed before the updated service worker takes over. Clearing site data would risk deleting the local archive.

## Phase 1 critical UX fixes

### Import actions and repeated exports

Opening **Import chat** from an empty conversation had started a different workflow from the equally named sidebar action. The sidebar supplied only a folder ID. That left an empty entry behind when the user expected to fill it. Both buttons now pass the same conversation into the importer. The existing transaction still validates the empty entry before saving. **Import as a new conversation** lets the user explicitly switch to the general importer before picking a file. That switch resets the dialog state so a previous selection cannot carry over to a new destination.

A populated WhatsApp conversation now offers **Import more messages** from its actions menu in the list and the reader. This opens the existing merge workflow with the conversation ID fixed. The worker receives that ID for the initial read, date changes and mixed-archive format selection. The preview still shows overlap and recovery choices. The footer shows how many possible duplicates will be retained and warns that merging cannot be undone. The skip option stays unchecked. The other three platforms retain their existing separate-copy behavior for populated chats.

When creating new conversations, the importer checks the selected platform, input filename and total input bytes against stored import history. A possible repeat gets a warning next to the action buttons. This is a hint. Different exports can share a name and size, and an archive can contain other chats intended for a later import. Renaming a file, modifying it or picking a different first part of a multipart export can prevent a match. This check never deletes, combines or drops any messages. Broader duplicate management remains outside Phase 1.

### Back navigation

Browser Back could move to another folder with a dialog still displaying the old destination. The drawer and native dialogs now share a temporary history entry at the current URL. Choosing a different library entry replaces that temporary entry. Back dismisses the open surface through its cancellation handler, so active import and backup workers can finish cancellation safely. Only a boolean marker is added to browser history state. No message text, filenames or search terms are included in it.

The first implementation treated the brief gap between an action sheet closing and the following dialog opening as a completed dismissal. Chrome then delivered a delayed navigation event that closed the new dialog. This broke New folder, New conversation and Share text in the browser tests. Deferring the removal check until the next frame lets the new dialog take over the entry. Separately tracking a traversal initiated by the close button keeps its completion from cancelling a different dialog.

### Reading, selection and text sharing

The gallery tabs unmount the message list. Its selection map used to disappear with it. The conversation viewer now owns the map, so switching through Media, Audio, Documents and Links preserves the chosen messages. The list can still unmount and release media resources. Selection is temporary and belongs to the current conversation. It clears when the user clears it, leaves the conversation or reloads.

Captionless attachments previously offered an empty share preview or copied a WhatsApp attachment marker. The text actions now use the message body or caption. WhatsApp export markers, omitted-media labels and standard bare media filenames are excluded using the same patterns as attachment matching. Source messages and files remain intact. Rows without meaningful text explain the limitation in the action menu and still support bookmarks and existing media controls. A final guard prevents blank text from reaching native sharing or the clipboard.

### Mobile layout and backup feedback

The fixed-height controls could leave no reading area at 640 × 320 when the search strip, selection tools and expanded Telegram import notes were all present. The first compact layout recovered space for messages but screenshots showed that scrolling the outer viewer could clip the Focus or First and Last controls. The revised short-window layout shares rows for navigation and results, section tabs and reading tools, and selection and import notes when there is room. Narrower windows retain a scrollable fallback.

The backup dialog used to append errors and completion messages below the backup and restore controls. On a phone, the operation could finish with the result entirely off screen. The dialog now scrolls the main content separately, with a dedicated feedback area for progress, cancellation, failure and completion. A regular download still asks the user to check their downloads because browser download completion cannot be guaranteed.

### Verification

The optimized static build and TypeScript check passed. All 67 automated tests passed without skips. The new [critical UX browser test](tests/critical-ux-browser.mjs) uses a fresh Chrome profile, explicit touch emulation and synthetic ZIPs. It loads the local staging build, waits for the service worker and switches offline before creating or importing any conversations. It checks both import paths, Back navigation, the separate-chat choice, captionless media, selection across all four gallery tabs, previewing selected text and the repeat warning. The WhatsApp case confirms an overlapping merge without skipping and verifies that both repeated messages remain in the original conversation.

| Synthetic export | Portrait width | Previous message area at 640 × 320 | Updated message area at 640 × 320 |
| --- | ---: | ---: | ---: |
| WhatsApp | 320 px | 42 px | 134 px |
| Telegram with notes expanded | 375 px | 0 px | 125 px |
| Messenger | 360 px | 42 px | 134 px |
| Instagram | 390 px | 42 px | 134 px |

These figures measure the message scroller in CSS pixels with both a search result and a selection active. The test checked that the Focus, Copy and First controls remained visible and unobstructed. The 320 × 568 backup test checked that an invalid ZIP error, successful download preparation and successful restoration were visible without scrolling to find the response. The existing nested folder, backup, and reading tests passed, including original conversation identity after reload, attachment hashes, recovery, bookmarks, reading position, share cancellation and manual clipboard fallback.

Search and readiness regressions also passed. The 105,000-message search run exercised recursive scopes, Unicode, long jumps, offscreen selection and text sharing. Four example queries took 163–407 ms on this machine. The sampled automated accessibility scan reported no violations. Offline reload with the preview server stopped, the installability check and the four platform import checks passed.

These tests used desktop Chrome with mobile viewport and touch emulation. Physical Android Back gestures, iOS Safari, native share targets and real device storage behavior still require device testing. Expanded import notes have their own short scroll area. Rotating the device can move the highlighted message outside the visible area while its selection is retained. This local Phase 1 build has not been deployed.

## Phase 2 library usability improvements

### Identifying the right conversation

Mobile library rows hid all secondary text. A folder looked the same whether it was empty or contained several conversations. In Recent and Favorites, a name alone could refer to chats from several services. A second import could even produce two entries with the same name, platform and path. This made choosing a backup or confirming a deletion unnecessarily risky.

The library now shows direct child counts for folders and message counts for conversations, including empty ones. Recent and Favorites show the platform. The new [library metadata helper](src/core/libraryInfo.ts) indexes the existing library entries in memory. It counts children in one pass and groups conversations by platform and trimmed, case-normalized NFC name. It uses creation time and the entry ID as a tie-breaker to assign display numbers such as “1 of 2”. Opening or favoriting a conversation does not change its number.

Rows with repeated names include the message date range when available. Instagram dates use the device time zone, consistent with the reader. The same numbering follows a chat into the sidebar, breadcrumbs, action labels, search results, search scopes, WhatsApp merge choices and backup targets. Rename, move and delete dialogs show the path and count. The delete dialog retains the irreversible deletion warning, nested entry count and existing snapshot check. No saved names, IDs, timestamps, messages or backup records were rewritten.

### Imports and name conflicts

The original repeat check compared the filename and byte count. A renamed export could avoid that warning, while selecting a different chat from the same ZIP could trigger it. The filename hint remains advisory. The preview separately checks names in the actual destination and among selected chats in the same batch. The worker includes the prepared names for batches so the check uses the names after any encoding repair. A single conflicting name offers **Keep both**. Changing the name or destination updates the warning. Creation, rename and move also warn about another conversation with the same name in the destination.

Choosing **Keep both** creates an independent conversation. No content is skipped on the basis of a name, size or date. The existing WhatsApp merge preview still requires an explicit choice, with skipping and attachment recovery off by default. The initial typecheck caught that the WhatsApp choices were typed as general library entries. A conversation type guard now narrows the list before reading chat dates.

On a small screen, the destination select could be below the visible part of the preview. The import footer now shows the destination beside the final action. Tapping the editable path focuses and scrolls to the corresponding select. For example, opening a Telegram export from **Import here** in a WhatsApp folder leaves confirmation disabled until a Telegram folder is chosen. A manually chosen folder that disappears is not silently replaced with the platform root. A pinned conversation retains its fixed destination. If the library reports that it has been moved, renamed, removed or filled during an empty-chat import, the dialog asks the user to reopen it.

Multi-chat selection used to keep checked conversations outside the search results or current page without making that obvious. The picker now counts selections outside the visible page. **Review selected** shows only the chosen entries across pages and allows deselection in multi-select mode. Returning to the list retains the search text. Repeated source names have numbers based on export order so that filtering does not change which entry is which.

### Backup and restore on small screens

Starting a backup from a library row previously required opening the item or finding it again in a long list. The action menu now passes the selected ID directly to the backup dialog. The dialog shows the current scope and entry details and disables backup creation if that scope disappears. The full-library option remains available. **Create backup** and **Restore backup** appear together above the detailed limits and storage report. The unencrypted ZIP warning, file limits, storage caveats, verification step, trust warning and separate progress and error area remain in place.

### What failed during mobile verification

At 640 × 320, the import footer could shrink until only the destination remained visible when a duplicate warning was present. The footer now reserves its space and shares a row between the destination and actions in short, wide windows. The warning sits above that row. A screenshot then showed a second problem. The native dialog height limit still clipped the bottom edge even when the center of the button passed the initial hit test. The form now owns the height limit, and the browser check compares the controls with the dialog bounds as well as checking their hit targets.

### Verification and limits

The optimized static build, TypeScript check and all 69 automated tests passed with no skips. [Library metadata tests](tests/library-info.test.mjs) cover Unicode equivalents, repeated Malayalam names, emoji, folder boundaries, stable numbering, counts and excluding a chat from its own conflict check. The new [library browser test](tests/library-ux-browser.mjs) runs locally with synthetic ZIPs in a fresh Chrome profile. It waits for the service worker and goes offline before importing.

| Platform | Touch viewport | Checks |
| --- | --- | --- |
| WhatsApp | 320 × 568 | Folder import, platform correction, repeated import, scoped ZIP download and verified one-chat summary |
| Telegram | 375 × 568 | Folder import, repeated import, destination summary and backup scope |
| Messenger | 360 × 568 | Folder import, repeated import, Unicode name and backup scope |
| Instagram | 390 × 568 | Folder import, repeated import, local dates and backup scope |

All four cases checked counts, Recent and Favorites, separate IDs after keeping both copies, the deletion preview, folder and chat backup targets, and the visibility of the destination and confirmation action at 640 × 320. A separate 55-chat Telegram fixture at 320 × 568 checked selection across pages, filtering, reviewing two identical names, the batch warning, deselection and clearing. The desktop check used dark mode at 1280 × 800.

The Phase 1 checks, nested empty-conversation imports and offline reloads, backup and restore with media hashes and bookmarks, reading position, sharing fallback and large-library search passed. Four sample searches over 105,000 messages took 156–436 ms on this machine. Chrome reported no installability errors. The sampled axe checks reported no violations. The readiness run covered all four platforms and reloaded the workspace with the preview server stopped.

These results use Chrome with emulated touch and viewport sizes. Physical Android and iPhone keyboards, native select menus, download handling and screen readers still need device checks. Name matches cannot prove that two exports contain the same messages. Display numbers can change if a matching chat is added, removed or renamed. Folder counts describe direct children. Deep paths may be shortened on screen. There was no database migration, new dependency or deployment in this phase.

## Phase 3 reading experience

This local change covers UX review items 15, 16, 19 and 23. The library design, archive folders, search controls, data storage model and public pages stay in place.

### Reading controls and perspective

On a narrow phone, the perspective label disappeared and left a selector saying only “Neutral”. It competed with the date button, three font controls and Focus. The normal toolbar now keeps Jump to date, Reading and Focus directly accessible. [Reading settings](src/features/viewer/ReadingSettings.tsx) groups perspective and text size in a native dialog that opens as a bottom sheet on phones. A visible label and a short explanation show what choosing a sender does. Selecting a participant places their messages on the right. Neutral restores the original alignment. This affects the view only.

The dialog reuses the conversation’s existing perspective field and the existing browser text-size preference. A preview and pixel value show changes immediately. Focus mode keeps the same size controls in reach without showing the normal toolbar. Switching sizes continues to use the saved virtual reading position. No new preference store or external service is involved.

### Returning from the gallery to the right message

Gallery entries previously stored counts, filenames and asset IDs. Counts alone could not locate the message, and filenames could repeat in different folders. URLs can appear more than once. A Telegram text link may display only its label in the message.

**Show in chat** uses the conversation ID and a local message sequence. The [gallery](src/features/viewer/Gallery.tsx) opens the Chat tab and the reader uses its existing virtual jump and highlighting behavior. The message scroller receives focus. The lookup does not open the URL or fetch media. An unlinked file has no jump action. A reused file opens the first message referencing it. Each URL occurrence has its own gallery entry and can return to its own message.

New imports retain an optional source sequence on gallery assets. URL references use the same link extraction rules as before. Attachment sources are assigned after Messenger and Instagram timestamps have been sorted and after optional WhatsApp overlap removal. When an incremental import recovers a missing file, it keeps the original reference. Portable backups retain the optional field. Restore checks that a supplied value is an integer in the conversation’s range. Older backups remain readable. This required no IndexedDB version change or bulk rewrite.

[Local lookup](src/db/library.ts) checks the referenced message before jumping. Existing libraries without source pointers are read on demand in pages of 256 messages. File references match by asset index within the same conversation. The fallback counts URL occurrences in gallery order, including Telegram text links. Changing tabs or starting another lookup cancels the prior navigation. The fallback never reads attachment blobs. If a source cannot be located, the user stays in the gallery with an explanation.

### Mobile layout and problems caught during testing

The reader uses the original icons and type styles. The updated mobile controls reserve at least 44 × 44 CSS pixels for the tested actions, including Health, the settings controls, gallery navigation, message actions and the close controls for backup, Health and the full-screen viewer.

The first narrow landscape run revealed that the warning dot beside Health pushed the gallery tabs slightly past their available width. We gave the gallery side more room in the shared landscape row. At the narrowest sizes the redundant Health icon can disappear while its text and warning remain. At 640 × 320 with search and message selection active, the measured chat area was 128 px for WhatsApp, Messenger and Instagram and 121 px for Telegram with expanded notes.

The new browser test initially passed a raw File to a test API expecting a file payload. It now converts the generated WhatsApp ZIP in the same way as the other platforms. The test also locates the perspective control by its accessible combobox name. Another assertion assumed the first Messenger media card was a photo. The fixture’s export order actually puts a sticker first, while the timeline sorts by time. The test now checks the sticker and the photo separately against their own source messages.

### Verification

The optimized static build and TypeScript check passed. All 71 automated tests passed with no skips. The [gallery lookup tests](tests/gallery-source.test.mjs) cover duplicate filenames, isolation between conversations, a reference beyond two legacy pages, cancellation, unlinked files, repeated URLs and Telegram text links. The [backup tests](tests/backup.test.mjs) also check recovered attachment locations and restored gallery sources.

The new [reading browser checks](tests/reader-ux-browser.mjs) use freshly generated synthetic ZIPs, disposable Chrome storage and touch emulation. The test disconnects the browser after service worker setup and before importing. It checks perspective changes and reset, text size after reload, Focus mode, Back, target sizes and the actual visibility of the expected source message after each jump.

| Platform | Portrait viewport | Gallery cases |
| --- | --- | --- |
| WhatsApp | 320 × 568 | 1,500 messages, reused image, unlinked image, document and the second occurrence of a repeated URL |
| Telegram | 375 × 568 | Photo, voice note, document and a formatted link with a separate destination |
| Messenger | 360 × 568 | Sticker, photo, audio, document and shared link across two JSON parts |
| Instagram | 390 × 568 | Photo, audio and shared link across two JSON parts |

All four also ran at 640 × 320. The desktop check opened settings at 1280 × 800 and dismissed them with Escape.

The existing critical UX and library tests also passed, including selection across tabs, nested folder imports, empty-conversation identity, visible backup feedback and duplicate handling. The backup, reading and search regressions passed with matching media hashes and bookmarks, saved reading positions, text-only sharing, clipboard fallback and offline reload. Four example queries over 105,000 messages took 176–571 ms on this machine. The readiness test reloaded the app with the preview server stopped. Chrome reported no installability errors and the sampled axe checks reported no violations, including the mobile reading dialog and media gallery at 320 × 568.

### Remaining limits

A reused attachment opens its first reference. Older archives may take longer to locate a late message. Old Telegram exports without complete text-link metadata can make a link’s original position ambiguous. Synthetic audio exercises gallery navigation and unsupported playback handling. It does not establish codec compatibility on a phone. Physical Android and iPhone testing, native picker behavior and screen reader checks remain outstanding. This phase was tested locally and has not been deployed.

## Phase 4 final polish

### Sharing readable dates without rewriting the archive

The share preview used the original timestamp string. It could show an ambiguous numeric date from WhatsApp, raw Unix seconds from Telegram or an ISO string from Messenger. The reader already had parsed times, including the date order confirmed at import. Parsing the original text again could reverse the day and month or move a timezone-free message to a different day.

[Timeline](src/features/viewer/Timeline.tsx) now passes the parsed time and platform with each selected row. [Text selection](src/core/selection.ts) formats the date only when **Timestamp** is checked. Single and multiple selections use the same preview text, including when the native share sheet is unavailable and the user copies the preview. Plain copy and the default share preview keep timestamps off. Malformed entries without a usable parsed date keep their message text and get no invented date. No imported record, index, bookmark, backup or database version changed.

| Platform | Clock used for sharing | Example from the offline browser test |
| --- | --- | --- |
| WhatsApp | The imported wall clock, with nonzero seconds retained and no guessed timezone | 31 Jan 2026, 12:30 |
| Telegram | The exported calendar time and any supplied offset. Unix seconds use UTC. | 6 Apr 2025, 14:00:00 UTC |
| Messenger | UTC, consistent with the reader | 5 May 2024, 23:00:00 UTC |
| Instagram | The viewing device’s local time with its zone. The test used Asia/Kolkata. | 10 Mar 2024, 10:29:59 GMT+5:30 |

A Telegram record can have both a damaged date string and valid Unix seconds. The parser can use the seconds while retaining the damaged string as source evidence. Before reusing an offset, the formatter checks that the original calendar fields match the parsed clock. Tests cover this fallback, a fractional ISO timestamp, explicit offsets, a zone-free date, Unix zero and unavailable dates.

### Help that keeps the archive open

An offline user could follow a guide link out of a working archive and land on a browser error. [Export help](src/features/library/ExportHelp.tsx) now opens in a native dialog inside the workspace. The current platform is selected when available. From My Archives it starts on WhatsApp and offers all four platforms. The body scrolls separately from the close button, including in a short landscape window. Back dismisses the dialog through the existing overlay history handling. Reopening starts at the top.

The public pages and dialog render the same [guide instructions](src/site/GuideInstructions.tsx), including import limits, device memory risks, keeping originals, browser storage loss and unencrypted backups. The guide text travels with the cached workspace. No wider service worker scope, separate page cache, connection probe or new dependency was needed. When the browser reports offline, the sidebar shows **Offline** and the guide omits its web link. On reconnect, Home and the full web guide open in separate tabs so a failed connection leaves the archive available.

### Labels and responsive layout

- The empty bookmark view now points to the message’s three-dot menu and **Bookmark message**. The previous instruction referred to a button that only appears after bookmarking.
- The reader and mobile footer use the library’s existing count formatter. The single-row fixture displays **1 message**. All four platform pages and guides distinguish **Import chat** in My Archives from **Import here** in a platform or folder.
- A 420 px sidebar leaves only 348 px for the reader at a 768 px viewport. The old gallery breakpoints looked at the entire window. The tabs and Health control now adapt to the reader width. Wide readers retain their icons and labels.
- The first tablet screenshots showed an additional problem. A media card sized against the whole window could extend past its message bubble. Inline attachments now use the available reader width on narrow layouts and are capped by the bubble. A screenshot immediately after returning from a gallery could also catch an image before the virtual list finished measuring it. The updated test waits for image decoding and checks the settled row bounds, the bubble width and horizontal overflow. The existing virtualizer remains unchanged.

### Local verification

[Phase 4 browser checks](tests/polish-browser.mjs) used a fresh Chrome profile and synthetic exports. The test waited for service worker control, switched offline and reloaded before opening help or importing. It exercised WhatsApp at 320 px, Telegram at 375 px, Messenger at 360 px and Instagram at 390 px. It also checked bookmarks and guide selection at 320 × 568, scrolling to the backup warning at 640 × 320, all five tabs and Health at 768 × 1024 with the widest sidebar, and toolbar fit through 1280 px. Reconnecting restored website links. Screenshots stayed under the ignored local cache.

The first accessibility audit reported a label mismatch during thumbnail loading. An image button showed **Loading…** while its accessible name was **View** followed by the filename. [Attachment previews](src/features/viewer/Attachment.tsx) now show a decorative loading icon inside the named image or sticker button. Its animation respects the reduced-motion setting. The accessible name stays stable, and standalone previews retain their loading text. The audit still runs as soon as the gallery opens.

The final local unlisted build, TypeScript check and all 72 automated tests passed. [Readiness checks](tests/readiness-browser.mjs) verified all four public guide and platform page labels, the noindex header, a 320 × 568 in-app guide dismissed with Escape, and offline workspace reload with the preview server stopped. The final sampled axe checks reported no violations, including the mobile gallery. Chrome reported no installability errors.

The offline regression runs covered empty-conversation identity after reload, nested import destinations, duplicates, selection across tabs, reading controls and positions, gallery jumps, search, bookmarks, copying, share payloads and clipboard fallback. Four example queries over 105,000 messages took 163–447 ms in the final local search run. The PWA test retained a nested conversation through the v1 to v4 migration, retained the active cache after a failed update and applied a valid update once the old tab closed.

The backup regression initially passed. During the final rerun Chrome aborted a reload immediately after a successful restore. The test clicked Close and called reload while the dialog’s temporary browser history entry could still be unwinding. [The backup test](tests/backup-browser.mjs) now waits for both dialog dismissal and removal of the overlay history marker before continuing. No backup or restore code changed. Three consecutive runs passed with an offline reload, matching restored messages, bookmark and media checks, rejection of a truncated ZIP and no unexpected requests.

### Remaining limits

The workspace must have successfully cached the updated build before offline use. Website availability follows the browser’s online indicator, which cannot establish that a particular site is reachable. The public homepage and external links still require connectivity. Actual clock labels can vary with the device’s timezone data. The test used Chrome touch emulation and synthetic archives. Physical Android and iPhone behavior, Safari, screen readers and real native sharing destinations still need device checks.

Phase 4 was tested locally. No deployment, commit or push was performed.

## Phase 5 import and backup safeguards

### Choosing a WhatsApp date order

On a short phone screen, the ambiguous-date warning could be visible while the control that resolved it was further down the form. The disabled import button gave little indication of what to do next. The [import dialog](src/features/import/ImportDialog.tsx) now puts the date order immediately after the preview warnings and before the sample messages. If a choice is required, the control expands, receives focus and scrolls into view. Changing the order reruns the parser on the original file and recalculates any merge comparison. Automatic detection and manual overrides remain available. An unresolved date still blocks saving.

### Reviewing a possible wrong-chat merge

A user could choose another WhatsApp conversation with a similar name and permanently append the wrong history. A common participant might be the phone owner. A large amount of date overlap can also be misleading when two histories have no matching messages.

- [Merge review](src/core/merge.ts) compares distinct sender names after trimming, Unicode normalization and case conversion. It uses the existing exact comparison of the saved ending against the incoming beginning. The original text, timestamps and names remain intact.
- Review is required when no names match, there are too few names to compare, or just one name matches without a matching sequence. It also warns when incoming dates go backwards without a matching sequence. The [review panel](src/features/import/ImportSafety.tsx) shows both date ranges and sample names, explains the risk and requires an explicit check before **Confirm merge** becomes available.
- Selecting another file, destination conversation or date order clears the approval. The [worker](src/workers/import.worker.ts) also rejects a save missing the required decision. Existing duplicate skipping and missing-file recovery stay separate and optional. A merge still appends rows in source order and cannot be undone.

### Reviewing files without a matching message

A WhatsApp ZIP may contain unrelated documents, duplicate filenames or even another export. Previously these files could become part of the local archive and subsequent backups without the user realizing it. The preview now reports the number and combined size of unlinked files. **Review files** brings the user to a choice between excluding and keeping them. Neither is selected initially. The expandable list shows paths and sizes, starting with 25 entries to avoid building thousands of rows on a phone.

Skipping overlapping messages can leave a previously linked attachment unused. A second reference in the retained messages can keep it linked. An explicit recovery can also use that file to repair an existing missing attachment. The preview accounts for these cases and resets the file decision when those options change. Choosing exclusion updates the count and storage estimate. The worker checks available storage again before saving.

[The database writer](src/db/library.ts) resolves references against the full list before filtering. Removing one of two matching filenames too early could make an ambiguous reference look unique. Excluded originals are skipped during attachment extraction. Retained files use their original ZIP positions for reading and receive contiguous archive indexes when stored. This keeps messages, galleries and restored backups aligned. The changes require no database migration or change to the portable backup format.

### Making backup scope explicit

The general **Backup & storage** entry could silently preselect the open folder or chat when the user intended to protect the whole library. It now opens on **Full library**. Named folder and conversation actions still preselect their own entries. The [backup dialog](src/features/backup/BackupDialog.tsx) spells out the scope on the action button, identifies storage totals as library-wide and clears stale feedback when the selection changes.

Both the normal download and the direct disk picker use a scope and local timestamp, for example `PastChats-Folder-2026-12-21-142530.pastchats.zip`. The other scope labels are `Library` and `Conversation`. Names of chats, people and folders are omitted from the suggested filename. The ZIP itself still contains private data and is unencrypted.

### Problems found during verification

- The existing quota test initially failed before its simulated second file write. Its synthetic ZIP contains an unlinked file and the old test sent no decision. [The worker test](tests/storage.test.mjs) now checks that omitting the decision is rejected, explicitly chooses to keep files for the quota and cancellation runs, and separately checks that a risky merge cannot bypass review.
- The old recovery test clicked the first and last checkboxes. Skipping a message can introduce another file choice between those clicks. [The backup regression](tests/backup-browser.mjs) now selects the named skip and recovery controls and checks that the recovery removes the unlinked-file prompt.
- The first phone check looked for a desktop-only count. The mobile footer includes a separator before the read-only label, so the assertion now checks the visible mobile count. The ZIP check also initially expected nine files at preview. There are eleven candidates, ten after excluding one, then a damaged file fails extraction. The test now distinguishes the preview count from successfully stored originals.

### Local verification

The static beta build and TypeScript check passed. All 76 automated tests passed with no skips. [Import safety tests](tests/import-safety.test.mjs) cover matching and mismatched names, Malayalam, missing names, earlier dates, reused attachments, exclusions and recovery. A synthetic ZIP with duplicate basenames, an unrelated JSON file, a linked text file and a web link exercised the archive reader, database, backup verification and restore. Only the linked original was requested during attachment extraction. Its contents and index survived restore, the ambiguous reference remained ambiguous and the unrelated file was absent. [The merge tests](tests/backup.test.mjs) also check that skipping an overlapping row and excluding its file leaves the original missing reference intact.

[Mobile import and backup checks](tests/import-safety-browser.mjs) used synthetic exports and an isolated Chrome profile. After service worker activation the browser went offline and reloaded. WhatsApp at 320 × 568, Telegram at 375 × 568, Messenger at 360 × 568 and Instagram at 390 × 568 each completed an import and three downloads. All twelve scope selections, action labels and suggested filenames matched. The WhatsApp run also checked the required date control, replacement of a file after merge approval, explicit confirmation, the resulting message count, filename review and exclusion. Screenshots stayed in the ignored local cache.

The existing Chrome suites covered nested and empty conversations, mobile Back, repeat imports, library actions, reader settings, galleries, search over 105,000 messages, bookmarks, sharing, offline refresh, migration, update handling, backup integrity and restoration. The automated axe audit reported no violations on the screens it checked, including the unlinked-file review.

### Remaining limits

Name, date and overlap comparisons are hints. They cannot establish that two conversations belong together. The user still decides whether to merge. Unlinked files are reviewed as a group. Keep the source export in case a file is needed later. Exclusion does not remove files already in an older import or backup. Suggested filenames use the device clock to the second and can repeat. Browsers and operating systems may rename downloads. The checks used Chrome touch emulation. Physical Android and iPhone devices, Safari, screen readers and native file pickers still need hands-on checks.

Phase 5 was tested locally. No deployment, commit or push was performed.

## Phase 6 mobile navigation and search

This change covers pre-launch review items 8–22. It keeps the library, viewer, import and search designs, the on-device storage model and the portable archive format. All checks used local builds and synthetic conversations.

### Back navigation and selection

The previous browser history handler accounted for a drawer or dialog. Focus mode, selected messages and gallery tabs were internal React state. Back could unmount the reader and discard the entire selection.

- [The existing Back handler](src/features/library/useOverlayBack.ts) now registers an exit action for the current reader mode. Dialogs still receive their normal cancel event first, including cancellation during worker operations. Otherwise a drawer closes, an open gallery returns to Chat, Focus mode exits or the selection clears. Each Back handles one step. The mobile header arrow also leaves the current reader mode before navigating to the parent.
- One temporary history entry is reused. The reader registers the next action as its state changes, so switching tabs does not create a stack of every tab visited. No query text, message content or participant names are put into browser history.
- [The timeline](src/features/viewer/Timeline.tsx) keeps the selection while switching tabs. **Show in chat** now closes the previous search or bookmark results before setting a gallery target. Previously a new source message could appear alongside an unrelated search counter.
- Once the requested row has loaded in the virtual list, focus moves to the target article without a second browser scroll. The article is programmatically focusable without adding a Tab stop to every message. Action menus focus their trigger before opening. Entry and search dialogs close during layout cleanup so the browser can return focus while the previous control is still available.

### Gallery paging and position

A 75-link example required scrolling all the way back to the top to change pages. [Gallery](src/features/viewer/Gallery.tsx) now displays the current page and adds the same Previous and Next actions below a multi-page grid. Page changes return to the heading. The existing 48-entry indexed reads and lazy previews stay in place.

Each open workspace keeps a map by conversation and gallery tab. It stores the numeric page cursors and vertical offset when leaving a loaded page. Returning from a source message, another tab or the folder restores the page and offset. Deleted conversations are removed from the map. No media, object URLs or query strings are retained in it.

### Search results, filters and formatting

- [Finder](src/features/search/Finder.tsx) offers **Done** above the expanded filters and **Show results** below them. Once collapsed, a compact row shows the applied sender, message type and date bounds. Each can be removed separately without erasing the query. The bookmark toggle and scope selector remain independent. On short screens, the expanded controls and results share one scroll area. The search input and close control share a row when height is especially limited.
- Empty conversations disable the local search button. The sidebar and keyboard shortcut still provide explicit access to global search.
- Import samples, search results, message tooltips and text sharing use the same [timestamp formatter](src/core/selection.ts). WhatsApp keeps its exported wall clock. Telegram preserves calendar times and known offsets, with UTC for Unix fallback. Messenger uses UTC and Instagram uses the viewing device’s timezone. Original timestamp strings remain available in storage and backups.
- Attachment-only results use readable labels for photos, stickers, videos, documents, audio and recognizable voice notes. WhatsApp markers no longer obscure the caption in filtered results. Searching for a marker itself still shows the matching text.
- [Highlighting](src/features/search/Highlight.tsx) combines Unicode match ranges with the ordered Telegram formatting spans. Matching text can cross a style boundary without flattening the rest of the message. The same rendering handles result snippets and the full reader.
- Telegram can store a link destination in the Links gallery while the message only contains its display text. The [search worker](src/workers/search.worker.ts) now checks the existing indexed Links group in bounded pages for Telegram text queries. It associates matches using the source message sequence, then applies the same sender, type, bookmark and date filters as a text match. The worker sends numeric asset references for destination matches. Visible results can read the matching URL locally and show it as highlighted text. No URL is opened, fetched or added to copied message text.

### Mobile layout and empty states

**Restore backup** and the in-app export guide now sit together above the platform list in a fresh library. Restore opens the existing Backup & storage dialog with the file chooser focused. The existing privacy warning and verification step remain. Once the library contains a custom folder or conversation, the usual backup and guide locations remain available.

The short landscape layout gives the gallery tabs more of the shared toolbar and uses the existing icons and accessible names for reading controls. Long senders are limited to two lines in a message bubble. The complete name remains in the message actions sheet, including when bookmark and selection controls compete for space.

### Problems found during verification

1. The first accessibility regression stopped while trying to bookmark a message. The test used the third child of the menu. Placing a sender paragraph among the buttons had moved Share into that position. The action sheet now renders the sender as separate descriptive content above the list of actions. The existing button order and the bookmark regression were retained.
2. The first filter screenshots were captured while the worker was still searching. Waiting for an actual result exposed a problem at 320 × 300. A long Malayalam name occupied enough lines to push part of the first result outside the dialog. Result headers now keep the timestamp on a separate line and shorten the sender visually. The conversation path can wrap so duplicate labels remain distinguishable. The library test selects the path independently from the sender and checks for clipping.
3. The fresh-library backup test now starts from the visible **Restore backup** action. It still checks invalid input, preview before writing, restore, bookmark and media integrity, and offline reload. The new mobile test checks that the actual file input is focused.

### Local verification

The optimized static beta build and TypeScript check passed. All 77 automated tests passed with no skips. The new search test checks that Telegram link matches respect the other filters, work with nonzero page offsets and do not duplicate a visible text hit.

[The Phase 6 browser test](tests/navigation-browser.mjs) ran offline after service worker activation and reload in a fresh Chrome touch profile. Each platform used a synthetic ZIP in an empty conversation. The test checked unavailable empty-chat search, import and result dates, focus after cancelling Rename, browser Back from Focus, gallery Back with selection retained, clearing the selection on the next Back, the mobile header arrow and removing an obsolete result counter after jumping from Media.

| Platform | Portrait size in CSS pixels | Message area at 540 × 310 with search and selection |
| --- | --- | --- |
| WhatsApp | 320 × 568 | 126 px |
| Telegram | 375 × 568 | 126 px |
| Messenger | 360 × 568 | 126 px |
| Instagram | 390 × 568 | 126 px |

- The Telegram test checked bold Malayalam matches in both the search list and reader, a destination found behind formatted link text and a captionless voice message with a removable Audio filter.
- The 75-link test used bottom pagination, jumped from page two to the correct message, recovered the scroll offset within three CSS pixels, reopened the conversation and recovered it again. It also checked menu Back before selection Back, the two-line sender limit and the full name in the action sheet.
- With a Links filter and the long sender, the complete first result fit after **Show results** at 320 × 568, 568 × 320 and 320 × 300. There were 213, 44 and 25 CSS pixels respectively between the end of the first row and the dialog bottom. These measurements describe this fixture at the default text size.
- The [search regression](tests/search-browser.mjs) measured 408, 189, 185 and 157 ms for four example searches over 105,000 messages in the final run. This is a local synthetic measurement. It does not measure a large Telegram link collection.
- Existing suites covered folders, repeated imports, backup scope and filenames, merge safeguards, restoration and media integrity, bookmarks, gallery jumps, reading settings, text sharing, offline reloads, PWA migration and update handling. The final axe checks returned no violations on the audited screens. The navigation and search tests reported no unexpected requests.

### Remaining limitations

The gallery position lasts for the current workspace session. A reload clears it. Changes in width and delayed image sizing can change which item occupies a saved pixel offset. Explicitly opening another conversation still ends a selection. Embedded Telegram URL matching requires a saved source sequence. Older exports without this metadata still support visible text search and gallery browsing. Destination searches do additional local work proportional to the Telegram links in scope. Only the first matching destination is shown for a message when the visible body has no match. Audio labeling uses available file naming clues and otherwise says Audio.

Chrome touch emulation and a reduced viewport do not reproduce every physical keyboard, gesture or screen reader. Physical Android and iPhone checks remain outstanding. This phase did not change the hosting domain, update flow or playback retry behavior.

Phase 6 was tested locally. No deployment, commit or push was performed.

## Phase 7 launch readiness

### Offline workspace and updates

**Problem.** A bookmark ending in `/app` depended on a server redirect. With the network disabled, the browser could fail before reaching the cached `/app/` document. A connection indicator also could not tell someone whether a complete workspace was stored locally. New builds could be waiting for an old tab to close without any visible explanation.

**Changes.** The main service worker retains the existing `/app/` scope and versioned, fixed asset list. The worker response allows a shorter `/app` scope. A second registration of the same script handles only the exact slashless navigation and sends it to the canonical workspace. It neither installs a second cache nor clears the first one. Direct navigation to `/app/index.html` also goes to `/app/`. Tests checked that a folder fragment survived these redirects. The homepage and public guides still need the network.

The sidebar asks the controlling worker whether its current cache contains every expected application URL. The reply is one boolean. No conversation, filename, fragment, search term or library identifier is needed. The sidebar distinguishes cache readiness from the current network connection. It checks again on visibility, connection and controller changes. A missing asset, unavailable worker or timed-out check cannot produce a positive readiness result.

A waiting worker now puts a small indicator on the collapsed sidebar control. The sidebar explains how to finish work and close all tabs and installed windows before reopening. There is no forced refresh during an import, backup or restore. Failed installations leave the working version active.

A 320-pixel screenshot showed the first version of the update notice cramped between the lock and appearance controls. The notice now gets its own row. The library keeps at least 84 CSS pixels of navigation height, and a short sidebar can scroll to the remaining controls.

### Playback failures and portable backups

**Problem.** The previous viewer wrote a decoder error to the asset record and changed Health counts. Backups carried that flag to other browsers. A temporary playback failure could therefore disable a valid file on another device.

**Changes.** Playback errors and retries now belong to the mounted preview. Inline, gallery and full-screen previews can retry. Closing and reopening a preview starts fresh. Download still uses the original local bytes. Health describes saved flags. Playback no longer writes to IndexedDB or changes a portable backup.

Older archives can contain the same unsupported flag for both decoder errors and rejected file headers. Retrying eligible legacy media compares the original size, expected kind and MIME type and checks the first 512 bytes with the import validator before any preview URL is created. A failed header check leaves the original available for download and stops retries in that view. Missing, ambiguous and corrupt entries do not gain a preview. No historical record is rewritten, even after a successful retry.

### Moving between site addresses

A different hostname, scheme or port starts a different browser storage origin. An empty library on the new site could be mistaken for data loss. Backup & storage now explains the transfer. The [migration guide](docs/domain-migration.md) includes notice copy, full and scoped backup instructions, checks before restoring, duplicate-copy behavior and rollback steps. It calls for keeping the old address working during a transition. There is no automatic redirect to another site or automatic transfer.

The [physical phone checklist](docs/physical-device-checklist.md) now covers all four platforms, tab and installed launches, update notices, media retry, share cancellation, keyboard behavior, memory pressure, offline aliases and migration. Running `node tests/phone-fixtures.mjs` created an isolated local set of synthetic TXT, ZIP and JSON inputs, including separate Messenger and Instagram multipart folders. These files are outside the deployment output.

### Verification and issues found during testing

- The local unlisted build and TypeScript checks succeeded. All 77 automated tests passed. The header test originally expected CSP as the first header on the worker. It now checks the additional scope header and still verifies CSP and cache policy. An older mobile test matched both the connection label and the new readiness line. It now requires the exact Offline label and checks readiness separately.
- The [launch test](tests/launch-browser.mjs) imported synthetic ZIPs offline in Chrome touch emulation at 320 × 568 for WhatsApp, 375 × 568 for Telegram, 360 × 568 for Messenger and 390 × 568 for Instagram. Each case injected image errors into the gallery and full-screen viewer, retried, decoded the result and compared stored asset records, reports and message and file digests. The Instagram invalid audio sample remained downloadable without an audio player after revalidation.
- A test profile reproduced an old unsupported flag on a valid photo. The test saved a four-platform library, opened a second loopback hostname with empty storage, restored offline, compared both libraries and retried the flagged photo after a reload. The new profile could decode the photo. The original library remained intact. The launch test reported no unexpected requests.
- The [PWA test](tests/pwa-browser.mjs) exercised an older database, a deliberately missing cache entry, a broken update, a waiting update, a narrow sidebar and cold offline navigation through all three workspace paths. Early runs saw an update timeout and a stale waiting notice. The test now checks the installing worker's current state as well as subsequent events, waits for the failed installation to clear and observes activation from a page outside the workspace before reopening offline. Three consecutive Chrome runs passed. Chrome also installed, launched and removed the PWA in an isolated profile. Edge passed the worker update and offline tests.
- Chrome 159, Edge 159 and Firefox 161 passed the local four-platform compatibility checks including an offline reload after stopping the server. The Chrome axe checks reported no violations on the audited screens. Existing browser suites passed for empty entries, nested folders, scoped imports and backups, merge and restore, search across 105,000 messages, bookmarks, reading positions, sharing, gallery navigation and mobile Back behavior.

### Remaining limitations

Offline readiness is a point-in-time check of cached application files. It cannot guarantee future availability or protect chat storage against eviction. If a host ignores the worker scope header, use `/app/`. An older build cannot show the new update notice until it has been replaced. Playback still depends on browser codecs. A legacy flag may need another retry after reopening. No media is transcoded.

No physical Android phone or iPhone was available. Native file pickers, sharing, downloads, screen readers, real keyboard layouts, installed storage behavior and memory pressure remain pending on both devices. Browser emulation and isolated desktop installation do not satisfy these checks. The migration rehearsal used local addresses. No live hostname or indexing change was made.

Phase 7 was tested locally. No deployment, commit or push was performed.

## Phase 8 archive reliability and data safety

### Empty exports and restore identification

**Problem.** A brand-new library could produce a valid ZIP containing no saved conversations or folders. Verification could then succeed even though the ZIP had nothing to restore. Counts and dates alone also made similar backups difficult to distinguish before committing to a restore.

**Changes.** In an empty library the dialog makes Restore backup the main action. If another chat contains messages but the chosen scope has none, the backup button is disabled with guidance. Both the UI and export worker check for archived messages. The worker checks before opening a writable stream. A selected tree with messages still includes its empty folders and placeholders. The restore verifier rejects a structurally empty manifest but accepts older backups containing only folders or empty conversations with a visible warning.

The verified summary now shows the chosen filename, backup date, scope, platforms and counts. The expandable list shows paths, conversation and folder names, and predicted conflicts in batches of 25. The worker sends a small projection of the verified manifest to the dialog, keeping message bodies and files out of the list. Focus moves to the verified summary before confirmation. Preview and restore use the same sibling naming rule. The write transaction checks names again because a different tab could change the library. The existing checksum, space and record validation steps still run. Restore creates copies. The portable format remains version 1.

### Download memory risk

**Problem.** The maximum ZIP size could be mistaken for a guarantee that a phone had enough memory for that backup. A regular download prepares a complete Blob before the browser saves it. Direct writing, where supported, streams to a file.

**Changes.** The dialog explains the chosen path. At 128 MiB of reported saved media in the selected scope, downloads display a stronger warning with alternatives. This is a conservative UI threshold, not a device memory measurement. It excludes message text and ZIP overhead. Changing the selection recomputes the warning. Progress updates reuse the calculation. No capacity or import safety limit changed.

### WhatsApp text and merge review

**Problem.** A sentence such as “Please call if you like (file attached)” could generate a missing file and lose its visible text. An inline reference like “The reference is <attached: notes> and the cost is $55.” could lose words in reading and sharing. The underlying transcript still had them.

**Changes.** Attachment matching and caption cleanup now share a line recognizer. Named markers must stand alone and contain a plausible filename and extension. Omission markers and known standalone WhatsApp media names remain supported. Inline references and ordinary phrases are retained. Verified examples include Unicode paths, multiline captions and Android and iOS marker styles. Ambiguous or localized filenames can remain unmatched. A sentence exactly resembling a valid marker can still be ambiguous.

**Problem.** Two shared senders could let an unrelated newer export pass without an extra warning, even with a different filename, a third participant and no messages in common at the merge boundary.

**Changes.** Every nonempty WhatsApp merge with no exact match between the saved ending and incoming beginning requires an explicit check. The review compares the saved title, incoming filename, dates, sender samples, shared names and names unique to each side. The save transaction rejects a stale preview if the target was renamed. Users still choose whether to skip an exact overlap. Import order, duplicate retention, attachment recovery and original source records remain intact.

### Links and media

**Problem.** Trailing punctuation cleanup could drop the closing parenthesis from a URL such as `https://example.invalid/Article_(2025)`. The shared extractor now preserves balanced parentheses, brackets and braces while removing unmatched trailing closers and common sentence punctuation. This applies when building new link records. Existing saved galleries and health reports are not rewritten.

**Problem.** Older archives used a single unsupported flag for both failed media decoding and invalid file headers. A retry could appear and then disappear after the reader discovered the file was never eligible.

**Changes.** Visible flagged media with a recognized type is checked against recorded size, expected type and up to 512 bytes of header before a retry is offered. The reader checks again before creating a preview URL. Invalid or empty files, missing originals, unsupported formats, browser playback limitations and retryable failures receive distinct feedback. Stored originals remain available for download. Preview failures do not rewrite the archive or transcode files.

### Offline repair

**Problem.** The sidebar could detect a missing application asset but reopening the same version did not necessarily reinstall it.

**Changes.** A local build records SHA-256 integrity values for the service worker’s fixed list of shell assets. When online, a readiness probe can request missing assets only. Concurrent probes share the repair. Requests reject redirects and require matching bytes. The worker checks the cache again before reporting readiness. A failed or timed-out repair leaves the workspace unconfirmed for offline use. Reconnecting or revisiting the tab triggers another check. The repair process receives no message, filename, search query or backup data. Existing cache entries are checked for presence. Repair cannot recover evicted chat data.

### Local verification

- The static unlisted beta build and TypeScript check passed. The automated suite passed all 81 tests. New coverage checks blocked empty exports before opening the writer, legacy folder recovery, verified scope and conflict names, text retained during sharing, URL punctuation, merge review and stale targets after a rename.
- Chrome touch emulation used WhatsApp at 320 px, Telegram at 375 px, Messenger at 360 px and Instagram at 390 px. All four imported synthetic archives offline and downloaded full-library, platform and conversation backups. Gallery previews, full screen, retry, selection, reading controls, folder navigation, narrow landscape layouts and bookmarks passed regression checks.
- At 320 px the [import safety test](tests/import-safety-browser.mjs) required review for two shared senders and one new sender with newer dates and zero overlap. It confirmed both WhatsApp sentences in the reader, no false file warning and the complete parenthesized URL in Links. The first extended test expected Back to go straight from Links to the folder. Correcting the test to return to Chat first matched the existing navigation. All four cases then passed.
- The [restore and media test](tests/launch-browser.mjs) checked four predicted name conflicts in the source profile and none in a clean origin. It compared the restored library with the original and verified retry for a previously flagged valid image. Invalid Instagram audio offered the original download without a retry button. A synthetic saved-media total exercised the 128 MiB warning, scope changes and direct-write option at 320 px. The test did not allocate a 128 MiB download.
- Chrome accessibility checks found no automated violations on the tested pages and workspace states. Chrome, Firefox and Edge passed the four-platform readiness checks, including offline reload, Unicode search and narrow layouts. Separate Chrome checks covered offline search with over 100,000 messages, direct backup writing, offline restore, media hashes and unexpected network requests.
- In Chrome and Edge the [offline test](tests/pwa-browser.mjs) removed an icon, served invalid replacement bytes, confirmed rejection and then repaired the same cache on reconnection. A separate broken worker update kept the old shell available. The first Edge run timed out waiting for the subsequent good update to install. Three consecutive clean-profile reruns passed without code changes, including the waiting update notice, tab close, database migration and offline relaunch. The intermittent timing issue remains unconfirmed.

### Remaining limitations

Mobile tests used browser emulation. Physical Android and iPhone checks remain pending, including memory pressure, native downloads, codec behavior and installed offline recovery. The 128 MiB warning cannot guarantee a successful download. Old attachment and URL records are not automatically reindexed. Sender and filename comparisons are hints. Check the source before merging. Backup checksums verify integrity and cannot establish authorship, and backups remain unencrypted.

All testing used local builds and synthetic data. No commit, push, deployment or change to indexing was made. Deployment awaits approval.

## Phase 9 mobile usability and library scalability

### Returning from a chat or a search result

**Problem.** Opening a conversation and using its parent arrow created another folder entry in browser history. The next browser Back could reopen the conversation. Opening a message from search also removed the dialog from the Back sequence, leaving no easy way to resume a long results list.

**Changes.** Workspace navigation now remembers the previous library ID when opening an entry. The parent action consumes an existing parent entry when possible. Direct links and jumps from an unrelated folder replace the current entry when going up. The history state carries navigation IDs and the transient overlay marker. Search text, filters and message content stay in the open application.

The existing overlay handler now distinguishes an open dialog, the drawer, reader modes and a pending return to results. Closing message actions leaves the reader underneath. Back from a match returns to the current search, and another Back closes search. The finder retains its query, scope, filters, results page and scroll positions. It identifies the selected message by conversation ID and sequence, moves focus back to that result and keeps it in view. This also works when navigating to a named library entry. Closing search or reloading still clears the search session.

### Large libraries and finding an entry

**Problem.** The earlier 500-chat review found 500 main rows, 508 tree rows, 502 dialog elements and 27,250 elements overall. Each entry created a hidden action menu. Names sorted lexicographically and searching only message bodies could miss a chat whose name did not occur in its messages.

**Changes.** [PagedItems](src/features/library/PagedItems.tsx) limits the main list and each expanded sidebar branch to 50 entries per page. Range selectors and previous and next controls appear above and below long lists. The main list remembers the chosen page for each folder in this workspace session. The tree follows the active branch. Favorites use the same controls. Row height can still adapt to long labels. Actions mount a native dialog only when opened. Locale-aware numeric sorting keeps Test Group 2 before Test Group 100.

A plain library or folder query checks names within the selected scope, including empty entries. Matching paths appear in a compact group, initially limited to five with more available on demand. Selecting a match opens it. An exact normalized sender match offers a shortcut to apply the sender filter. The message search worker and the virtualized timeline continue to handle message content. Message-specific filters suppress the library name group. Scope choices and worker requests are reused between result updates.

### Mobile reading, keyboard and sharing

**Problem.** Short viewports could push First and Last below the screen with search and selection active. At 568 × 290 the share dialog needed scrolling to find its primary action. Long names were truncated and a clock without a date or timezone was difficult to interpret on a touch screen.

**Changes.** The reader shares toolbar space at short heights. On very short narrow screens, the active selection and search layout keeps Back, search navigation and selection actions available. Clearing selection restores the full header. The narrowest compact view uses labeled icons for gallery tabs. Result paging, return-to-results, breadcrumb and appearance controls received larger touch areas. A selected message keeps its checkbox and action menu. Bookmark removal remains available in the menu.

The share dialog keeps Copy and Share text in a separate action row. Text preview and options scroll independently of those actions. The sender, timestamp, privacy and clipboard warnings remain available. The workspace requests content resizing with the keyboard. [The viewport hook](src/features/library/useKeyboardViewport.ts) accounts for browsers that shrink only the visible area. It ignores pinch zoom and small browser toolbar changes.

Tapping the current title opens the full conversation path and counts. Message actions show the full timestamp. Reading settings explain the exported clock for WhatsApp and Telegram, UTC for Messenger and device time for Instagram. Jump to date shows the available dates and explains invalid entries. The Text filter includes nonempty captions alongside the media category. Old derived search pages without the caption flag rebuild on demand. Original records, portable backup format and database schema are unchanged.

### Import review and completion

**Problem.** A malformed WhatsApp file could move focus past the reason that import was disabled. Multi-chat imports had an aggregate preview and returned to the destination without explaining what was saved.

**Changes.** A file with no valid timestamps brings its warning into view first. An ambiguous date still directs focus to the order selector. The footer identifies a blocking date decision, empty selection or missing name. The import dialog clarifies how to add WhatsApp messages to the current chat and reminds phone users about smaller exports and available space.

For multi-chat previews the worker supplies selected names, message counts, parser warnings and missing or ambiguous file counts. The expandable review shows 25 entries at a time. When the collection transaction completes, a dismissible notice reports chats, messages, saved files and any warning count. It disappears after ten seconds. Totals are computed after extraction so unreadable files are not counted as saved.

### Problems caught during testing

- Adding a completion field with an undefined value changed the response object for a single conversation. The existing identity test failed. The worker now returns the original response for one chat and includes the new summary only for a completed multi-chat import.
- The first compact layout passed for WhatsApp, but the Telegram fixture had import notes and pushed the bottom controls past the 290 px viewport. The header and result controls now share space during selection on short phones. The notes and both navigation controls fit on the rerun.
- In the initial landscape share screenshot the actions were visible but part of the clipboard notice was below the fold. Using the available width for the option labels made the notice and both actions visible together in the tested 568 × 290 view.

### Local verification

- The local unlisted static build, TypeScript check and all 81 automated tests passed. Tests include old index pages, WhatsApp markers, structured captions and the existing import, backup and restore safeguards.
- [The mobile library test](tests/mobile-library-browser.mjs) ran offline at 320 px with synthetic data. It reproduced the parent-arrow sequence and returned to the library without reopening the chat. It checked malformed TXT, a date outside the chat range, a Malayalam sender shortcut and the query, filter, selected message and scroll position on page two. A simulated keyboard reduced the visible height to 280 px with a 40 px offset. The search dialog remained within it.
- The same test imported 1,000 Telegram chats, then another 4,000 into one folder. The two batches took about 4.6 and 16.6 seconds respectively in the final run, including automated review and save. At 1,000 and 5,000 chats the main list rendered 50 rows, the sidebar had 61 rows and no action dialogs were mounted. The test observed 1,417 and 1,737 total elements respectively. It opened the final page, reloaded offline, found a chat by name and a folder by emoji, and found a Telegram caption through both Text and Images.
- [Navigation checks](tests/navigation-browser.mjs) exercised WhatsApp at 320 px, Telegram at 375 px, Messenger at 360 px and Instagram at 390 px with Chrome touch emulation. All four passed reduced-height and landscape checks at 320 × 290, 568 × 320, 768 × 340, 844 × 390 and 915 × 412. Copy and Share text were visible at 568 × 290. Additional checks covered gallery sources, timestamp details, selection, bookmarks, focus and reading positions.
- Chrome searched 105,000 synthetic messages with measured query times of 148–330 ms on this machine. Automated accessibility checks reported no violations on the sampled screens. The local regression runs covered all four importers, scoped backup downloads, restoring in a fresh profile, search, offline reload, cache repair, worker updates and unexpected network requests.
- Firefox 161 and Edge 159 also passed the four-platform smoke checks, including Unicode search, media, bookmarks, narrow layouts and offline reload after the local server stopped.

### Remaining limitations

Mobile coverage used emulation. A simulated viewport change cannot establish actual Android keyboard behavior, iPhone Safari layout, system Back gestures, native sharing or screen reader behavior. Physical phone checks remain pending. The library timings describe small synthetic text chats on this computer. Paging limits rows per branch. Metadata, search scope choices and expanded branches still scale with library size. An older library can take longer on its first search while cached pages rebuild. No automatic backup or storage guarantee is implied.

Phase 9 was tested locally. No commit, push, deployment or change to search engine indexing was made. Deployment awaits approval.

## Phase 10 final launch preparation

The local release candidate uses PastChats 0.1.0 beta and offline shell `pastchats-shell-67cdaf8fde997975`. The [launch checklist](docs/launch-checklist.md) records completed tests, outstanding physical checks, release decisions and rollback precautions. This phase leaves the archive schema, import limits, backup format, viewer and original HTML prototype unchanged.

### Public information and safe support

**Problem.** The footer explained some storage risks, but someone about to import a private export had to piece together important limits from several screens. A user looking for help could inadvertently post a real export to a public issue.

**Changes.** Added static privacy, terms of use, compatibility, help and feedback, and release notes pages. The privacy page separates local processing and storage from site requests, downloads, deliberate sharing and third-party links. The help page starts with an apparently empty library, then covers moving addresses, unsupported exports, missing media, backup problems, offline use and updates. It explains the public visibility of GitHub issues and asks for synthetic examples. The release page takes the version from the package. The owner still needs to review policy wording and reporting arrangements before public launch.

**Build issue.** The static export step had an explicit list of pages where it removed Next.js scripts. Adding routes without updating that list would leave unnecessary scripts on those pages. A shared resource list now feeds the footer, sitemap and static processing. The repository excludes JSON chat exports, so the initial status check also showed that the new list would be omitted from Git. Added an exception for exactly `src/site/resources.json`. Other JSON exports remain ignored. The export test checks the 15 public routes for metadata, links, distinct titles, sitemap inclusion and script-free HTML. The unlisted package removes the sitemap and sets noindex separately.

### Finding the right file on a phone

**Problem.** Long continuous instructions were difficult to resume after switching apps. There was no way to skip directly to the import steps. A generic link back to the library could also require finding the platform again.

**Changes.** Split the shared public and offline instructions into export, import and limits sections. Public guides use native jump links and keep Open library within reach on taller screens. Short landscape screens release the header to leave more reading space. The guide returns directly to the corresponding platform. The home page calls out HTML and device backup exclusions and WhatsApp-only merging. Compatibility covers multipart selection, clocks, unsupported variants, memory limits, trusted portable files and playback differences.

**Verification.** At 320 px wide, measured document heights including the footer were 2,082 px for WhatsApp, 2,184 for Telegram and 2,308 each for Messenger and Instagram. All four were shorter than in the preceding review. The [public audit](tests/readiness-browser.mjs) checked that headings remained visible after each jump. The [touch test](tests/polish-browser.mjs) opened each guide, tapped Import, checked the visible action and verified the matching library heading and Import here control. It also opened each bundled guide offline. The public pages require a connection.

### Installed app, updates and browser storage

**Problem.** Chrome reported a successful automated install and launch. Edge timed out on its headless launch request. In desktop mode both browsers returned a target ID, yet neither test could initially confirm a standalone window. Waiting longer and removing viewport emulation did not resolve it.

**Investigation.** A second local test runner initially could not use the installation command over its default connection. Using a pipe allowed the test to inspect the launched document. It reported browser display mode in both browsers even though the manifest specifies standalone. A target ID alone did not prove the app opened in its own window.

**Resolution.** The [desktop test](tests/pwa-browser.mjs) now explicitly chooses windowed launch on the temporary installation, checks the standalone media query, opens the migrated folder and checks its saved conversation again after an offline reload. Chrome 159 and Edge 159 both passed. The runner removed the temporary installations. This changes only test settings. Default installation behavior and manual launch still need a human check.

The same tests migrated a version 1 database to version 4, retained a nested chat, added the Instagram root, rejected a mismatched cache replacement, repaired a missing asset after reconnecting and kept the active version available through a failed update. A valid update waited until the old workspace closed. Offline aliases preserved the requested folder. The waiting notice cleared on the new version.

### Migration rehearsal and candidate safety

The [migration test](tests/launch-browser.mjs) used separate loopback origins on 127.0.0.1 and localhost. It backed up a synthetic four-platform library, checked conflict predictions on the source, confirmed the destination was empty, restored the verified ZIP and compared messages, files, imports and bookmarks. Both copies remained readable. The destination reopened offline and retried a saved image. The source reopened offline, downloaded another backup and verified it. No DNS, redirect, live storage or hostname changed.

The [candidate check](tests/candidate-browser.mjs) ran against the local unlisted package. All 19 HTML documents carried noindex, the global indexing header was present, the sitemap was absent and all 38 offline assets matched their SHA-256 values. The local ZIP contained 111 static files, passed the ZIP integrity check and had SHA-256 `371d8a7ab2a6c5fa3fe48610baf88096ba7d3859be2e5f0a07165997a584006d`. This identifies this specific local package. Rebuilds can have different hashes.

### Regression, accessibility and performance results

- The unlisted production build, TypeScript and 81 of 81 automated tests passed. Chrome 159, Firefox 161 and Edge 159 passed the four-platform browser checks, including offline reload after stopping the local server.
- Chrome touch emulation covered WhatsApp at 320 px, Telegram at 375 px, Messenger at 360 px and Instagram at 390 px, plus narrow landscape and tablet checks. Synthetic standalone files and ZIPs, selection, nested destinations, empty entries, search, bookmarks, galleries, media retry, sharing controls, navigation and reading positions passed. The three backup scopes passed on each platform. A fresh offline restore matched message and file hashes, import history and bookmarks. The request checks observed no unexpected application requests.
- Automated accessibility checks found no violations in the sampled desktop and mobile public pages, expanded help questions and tested workspace states. Layout checks covered widths of 320, 360, 375, 390, 568, 768 and 1,280 px. The home page loaded 241,028 encoded bytes on loopback. These measurements do not establish real network or assistive technology performance.
- The offline library test imported 1,000 small Telegram chats in about 9.0 seconds and another 4,000 in 26.9 seconds including review. The main list held 50 rows and the sidebar 61 at both sizes. Four queries over 105,000 synthetic messages took 679, 273, 298 and 200 ms. Other local tests were running during parts of this check. These are observations on this machine, not device performance guarantees.

### Remaining launch checks

Neither an Android phone nor an iPhone was available for a physical run. Generated new synthetic phone fixtures and expanded the [device checklist](docs/physical-device-checklist.md). Native pickers, sharing, keyboard and gesture behavior, screen readers, memory pressure, Home Screen storage sharing and real updates remain unverified. The final HTTPS origin and real account export menus also need confirmation. Keep the old site available throughout any approved move.

No commit, push, tag, deployment, indexing change or public launch was performed during Phase 10.

## Phase 11 import experience refinement

### Why the preview felt crowded

An ordinary archive could show a long name twice, the destination twice, a memory benchmark, a storage estimate and several parser diagnostics before a reader could check the conversation. The number of lines in multiline messages looked like an import failure. A high missing attachment count was easy to miss among smaller statistics.

The [shared preview](src/features/import/ImportPreview.tsx) now leads with the selected file, size and Change action. A long filename shortens visually. The full source names are in Import details. Three columns show messages, participants and files, followed by the date range. Messenger retains UTC and Instagram retains the device timezone. The file count follows the existing review choice when unlinked originals are excluded.

The name and destination remain editable for new chats. The footer avoids repeating the selected path. If a file belongs to a different platform from the open folder, the footer still directs the user to the required folder choice. Empty conversations retain their original path and identity. The selected conversation count and Change selection action share a row in multi-chat previews. For a single selected chat, Change selection sits beside its name. The existing controls for merging, duplicate review, legacy encoding, cancellation and unlinked files remain available.

Message samples and participants expand separately from Import details. Details contain source names, link and system counts, the unrecognized count, storage estimates, supported formats and limits. A missing attachment count now has an amber disclosure explaining what can still be imported. Ambiguous matches and unsupported or unreadable files have separate explanations when reported. Counts come from the pre-import inventory. A file that fails during extraction or playback can still change the eventual health report.

### Why WhatsApp produced two different warnings

The [parser](src/core/parsers/whatsapp.ts) already preserved a line without a new header by appending it and its original line ending to the preceding record. The old warning counted each continuation, including blank lines. It did not count failed messages. The new worker response carries the continuation count as a neutral preview note. Header detection, invalid-record preservation and the original text are unchanged. An unusual header that does not resemble a recognized timestamp can still become part of a preceding entry. The synthetic checks cannot establish the exact contents of a private archive.

The original chronology check compared consecutive timestamps across all records. An earlier group creation notice appearing after a later system notice could therefore suggest that the user chose the wrong date order. The parser now also compares valid participant timestamps, even across intervening notices and invalid records. If only system notices cause the reversal and participant timestamps are present, Import details explains that the notices are out of order. A participant reversal still shows Review. A transcript with only system notices still warns if its dates reverse. Every valid timestamp still contributes to the range and day separators. No record is reordered.

Ambiguous dates continue to require an explicit choice. Invalid exports remain blocked, and unrecognized entries remain visible. For a normally ordered WhatsApp export, the manual date selector is under Import details. The worker adds the two preview notes only to the message sent to the dialog. The saved chat schema and portable archive format are unchanged. Existing saved warnings are not rewritten.

### Memory guidance and safety

Before selection, the picker shows a short warning and expandable limits. After selection, the short warning remains for ZIPs or reported media at least 128 MiB, and standalone text or JSON totaling at least 16 MiB. These are display thresholds chosen for this pass. They do not predict memory availability. The earlier 1 GiB test measurement is under file limits. The storage loss reminder remains in the dialog, and insufficient space still blocks saving. No ZIP, quota, worker, privacy or backup limit was relaxed.

### Problems caught while testing

- The first 320 × 290 screenshot put the attachment notice below the visible part of the preview. In short windows the statistic labels now sit beside their values and the file row uses less vertical padding. The test checks the bottom of the warning against the footer and checks the primary button at its touch point.
- The first multi-chat layout showed the selection count twice. Combining the count and edit action removed the extra row. The Telegram regression initially looked for the old generic button style. It now targets Change selection and checks that both choices survive a return to the picker.
- An exact text-label lookup timed out on the manual date dropdown. The new test selects the control by its accessible combobox role and name, checks the reprocessed preview and changes the file again to check that previous warnings disappear.

### Local verification

- The unlisted static build and TypeScript check passed. All 83 automated tests passed. The [parser tests](tests/whatsapp.test.mjs) reconstruct the original transcript including CRLF, blank lines, emoji and Malayalam, and cover reversals across malformed and system entries.
- The [mobile preview test](tests/import-preview-browser.mjs) generated a synthetic 25.6 MiB ZIP in memory with 7,390 messages, six participants, 18 system entries, 37,018 continuation lines, 161 included files and 891 missing references. It checked the visible counts, collapsed diagnostics, manual date override, missing-file explanation, invalid input and replacement of the selected file. It ran offline at 375 × 720, 320 × 568, 568 × 320, 320 × 290 and 1280 × 800. The synthetic files exercise inventory and display, not the validity of actual documents.
- Chrome touch tests used WhatsApp at 320 px, Telegram at 375 px, Messenger at 360 px and Instagram at 390 px. They covered nested folders, empty conversations, repeated files, scoped backups, selection, reading, landscape and navigation. The 5,000-chat offline library test passed with paged batch review and Unicode lookup.
- The local candidate restored all four platforms into a fresh browser profile. Message and file hashes, bookmarks and import history matched. Search and gallery checks passed after offline reload with no unexpected application requests. All 38 offline assets matched the build and all 19 staged HTML documents carried noindex.
- Chrome 159, Firefox 161 and Edge 159 passed the four-platform regression suite including offline reload with the local server stopped. The Chrome accessibility audit reported no violations on the sampled pages and workspace states, including each platform’s preview.

### Remaining limitations

These were local tests with synthetic data and emulated touch screens. Physical Android and iPhone file pickers, screen readers, keyboard resizing and memory pressure still require device checks. On small screens, scroll the dialog body to reach additional options. No commit, push or deployment was made. The live beta and indexing policy remain unchanged pending approval.


## Public beta launch after Phase 11

### Hosting and discovery

The owner approved a separate Cloudflare Pages project at [pastchats.pages.dev](https://pastchats.pages.dev/). The previous address continues to serve the original unlisted Phase 11 build without a redirect. Libraries are local to their browser profile and origin. Existing users can stay on that site or move a private, unencrypted backup using the [migration guide](docs/domain-migration.md).

The public build used SITE_URL=https://pastchats.pages.dev and npm run build:pages. It includes the homepage and social metadata changes on top of Phase 11 commit 9683a5e. The 112-file Direct Upload ZIP had SHA-256 A0B8511DC265D4007D4D93CF14FC461AEA5A826A4B97FCEE324112F22D9AFB11. The public offline cache is pastchats-shell-6fffe793d5f94f38. The original beta retains pastchats-shell-23a15c358a700b51.

The public robots file advertises 15 sitemap URLs. Each has a distinct title and description, a matching canonical link and public social metadata. The library stays outside the sitemap with noindex in the document and HTTP headers. The previous project retains site-wide noindex and returns 404 for the sitemap. These checks establish eligibility for public indexing. Search engines decide when to crawl and list pages.

### Problems and verification

- Several routes briefly returned HTTP 522 during Cloudflare provisioning. Two subsequent complete passes matched the public HTML, workers, redirects, security headers and 38 offline asset digests. The separate old-site check also matched the prior build.
- Type checking and 83 automated tests passed. On the public site, Chrome touch emulation covered portrait and landscape navigation, imports, nested destinations, selection, search, galleries, bookmarks and backup scopes across WhatsApp, Telegram, Messenger and Instagram. All 15 public pages fit 320, 390 and 568 pixel widths. A 25.6 MiB synthetic WhatsApp ZIP exercised the compact preview and warning details.
- Standalone files and ZIPs imported offline in disposable profiles. Restored message and attachment hashes, bookmarks and import history matched. No unexpected application requests were observed.
- In a separate test using both live addresses in one profile, the public site started empty. A full backup from the original beta restored all four synthetic chats on the new site. An initial test waited for a folder row while the original URL still pointed at a conversation. Opening the original library root before the offline reload corrected the test. The source library matched the initial snapshot and produced a second backup.
- Physical Android and iPhone browsers, installed mobile apps and real device memory pressure remain unverified. No private exports were used.
