# PastChats v0.1.0 beta preparation

**Unlisted public beta.** The baseline is [Milestone 6](https://github.com/Jineshraj/PastChats/commit/bbf5230f76f1145de175ddbf9d09db7b33b758a0). The initial local checks used a reserved hostname. After the hosting decision changed, the beta was deployed through [Cloudflare Pages Direct Upload](cloudflare-pages.md) with noindex directives and without an Access login. Use synthetic data for testing.

## Why a single backup file

A stored WhatsApp ZIP just below 1 GiB can grow when the app adds message and attachment records, bookmarks, the manifest and a header for each media chunk. A similar problem occurs with many small files or repeated merges. A warning alone let users save a conversation they could not export.

The beta keeps one version 1 ZIP. Split sets would require the user to keep every part together and would need complete set verification before restore, safe cancellation across multiple files and a reliable multi-file workflow on phones. A single file retains the existing restore path, checksum coverage, direct writer and atomic database restore.

- The incoming WhatsApp ZIP and its expanded contents remain capped at 1 GiB each and 10,000 entries. Per-file and transcript limits still apply. The chooser shows these limits and a desktop memory observation before a file is selected. It repeats the guidance for large inputs. Browser storage estimates cannot predict memory availability.
- The stored-only portable file has a separate 2 GiB and 32,768-entry ceiling. Verification still rejects compressed and encrypted payloads, unlisted entries, unexpected layouts, inconsistent lengths, malformed records and checksum failures. Older app builds can reject these larger backups.
- Before a new import or merge commits, the worker budgets the entire resulting conversation, including its existing messages, every possible bookmark and folder path. Failure aborts the transaction. The check reads earlier messages in bounded pages, so a large merge takes additional time. The check does not run a full backup or reread old media.
- Back up larger libraries by conversation or folder. The guard applies to one chat at import time. It does not repair pre-beta chats that exceed even the new limits or guarantee enough storage, memory or successful download. Retain originals. See [backup limits and compatibility](backup.md).

## Local validation

| Check | Result |
| --- | --- |
| Static staging build, TypeScript and Node suite | Passed. 47 tests passed, none skipped. |
| Oversized merge | Synthetic legacy metadata represented 2 GiB of previous media. The attempted merge was rejected. Row counts, previous message, bookmarks and conversation metadata survived. |
| Entry and page limits | Planner accepted a 9,999-file layout over the former member cap. It rejected over-budget entries, an oversized JSON page and excessive total bytes. A 511-message chat plus two more messages crossed a page boundary and the backup verified. |
| Chrome 159, Firefox 161, Edge 159 | The staging copy passed TXT and ZIP import, Malayalam search, inline image, saved bookmark, narrow sidebar and offline reload. No unexpected page requests were observed. |
| Accessibility | Chrome axe-core reported no violations on the nine previously sampled screens. This does not cover every dialog state or certify accessibility. |
| Offline backup regression | A fresh profile restored a 69,507,435-byte library. The checks compared message and media hashes, history and bookmarks after reload. |

### Reproducing the previous size failure

A synthetic ZIP of **1,073,740,166 bytes** contained 16 stored binary attachments and a short WhatsApp transcript. This input is 1,658 bytes below 1 GiB. Its single-chat backup reached **1,073,814,061 bytes**, 72,237 bytes above the former cap. The Chrome test streamed to a real temporary browser-managed file handle, verified the backup and restored it as a second conversation. Health showed 16 saved files with no missing, ambiguous or corrupt entries. The test used a substitute for the operating system picker.

| Operation | Observed time |
| --- | ---: |
| Open importer through Health | 6.595 s |
| Export | 19.053 s |
| Verify | 11.628 s |
| Restore | 23.688 s |

Sampled Chrome process-tree resident memory rose from 521.9 to 1,765.5 MiB, also the highest sample through restore. Private bytes peaked at 1,640.7 MiB during import. Samples were roughly 100 ms apart. Shared pages can inflate the sum and brief peaks can be missed. This single Windows run does not measure actual phone capacity, a full 2 GiB backup, heavy video decoding or worst-case text density.

Follow [staging build instructions](cloudflare-pages.md) and the optional tool setup in [the baseline report](release-readiness.md). Run from the repository root with several GiB free. The fixture and temporary browser profile are disposable.

```powershell
node tests/readiness-browser.mjs chrome audit --staging
node tests/readiness-browser.mjs firefox --staging
node tests/readiness-browser.mjs edge --staging
python tests/measure-browser.py 1023 --backup
node tests/backup-browser.mjs --large
```

The final command uses the [optional large fixture](zip-import.md) and the normal static export from the same build.

## Privacy review

| Surface | Behavior and resulting disclosure |
| --- | --- |
| Import, search, media | Files enter workers and IndexedDB in the browser profile. Searches use local indexes. Imported HTML is not executed and links are not fetched. The workspace CSP blocks connections and the build disables the ZIP library's optional network loader. |
| Site and updates | Page loads, local assets and service worker updates make requests to the host. The hosting provider can see request metadata such as IP address and paths. Workspace navigation uses fragments. No chat content or search terms were found in the monitored requests. Guide links lead to third parties when opened. |
| Private testing | A restricted preview can involve Cloudflare Access sign-in and cookies. Access controls the hosted site. It cannot revoke a tester's downloaded files or cached offline copy. PastChats has no account service. |
| Browser profile | A shared unlocked profile may expose the library. The app provides no separate encryption or lock. Browser deletion, eviction, private mode and changing origin can remove access. Extensions, keyboards, OS settings and backups are outside the site's control. |
| Share, clipboard and files | Copy and Share pass selected text to the OS on user action. A Share request can fall back to the clipboard. Cancelling a native share does not trigger fallback. Downloads can enter synced folders. The application cannot control the receiving application or clipboard sync. |
| Backups | ZIP files contain readable messages and original media. SHA-256 checks help detect corruption. They cannot establish who produced an archive. Avoid third-party or unexpected backups. |

The homepage, platform metadata, shared footer, workspace notice and sharing guidance reflect these boundaries. Test requests and local source review provide evidence for the reviewed build. Repeat the network inspection after hosting configuration changes.

## Remaining gates

Complete both columns of the [physical device checklist](physical-device-checklist.md), confirm Edge standalone launch and review the unresolved Messenger guide steps from the baseline report. A private staging rollout still requires a confirmed hostname, tester allowlist, working Access rules and explicit approval. Follow the [Pages procedure](cloudflare-pages.md) before any upload. Only use synthetic data.
