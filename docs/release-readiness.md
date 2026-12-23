# PastChats release readiness · Milestone 6

This report records the Milestone 6 baseline. See the [v0.1.0 beta follow-up](beta.md) for the updated backup limits, import checks, privacy review and staging status.

**Decision — hold public release.** The local production candidate passed the core archive workflows on the three available desktop browsers. Keep the existing 1 GiB ceiling. Resolve or explicitly accept the open checks below before release. No site, public preview, domain or Cloudflare project was deployed.

This review covers the application source, data model, workers, publication routes, build and offline scripts, dependencies and automated tests, starting from [Milestone 5](https://github.com/Jineshraj/PastChats/commit/c4d39f9217786027739687731b003ebd8981376b). All browser tests used isolated Windows profiles and synthetic files on loopback. The results describe these builds and fixtures. They provide no guarantee for every malformed file, browser extension, device or future software update.

## Open issues and release checks

| Priority | Finding | Action before claiming support |
| --- | --- | --- |
| Release | The final HTTPS origin is undecided. Metadata was built with the reserved test hostname `pastchats.example`. Cloudflare routing, headers and edge caching remain unverified. | Rebuild with the approved hostname. After approval, follow the [host checks](cloudflare-pages.md) before directing users there. Never publish this test artifact. |
| High | A chat that imports successfully can be too large to back up. The backup adds metadata and chunk entries. Browser storage can also disappear. | Keep originals. Save smaller scopes and verify them independently. A single oversized chat cannot be split in format v1. Do not advertise automatic recovery or guaranteed coverage. |
| High | Physical mobile memory, iOS Safari, Android downloads, OS file pickers and native sharing were unavailable. | Test a real phone on each platform with synthetic data, including install, offline relaunch, import, cancellation, download, restore, text sharing and storage pressure. Avoid a mobile size guarantee. |
| Medium | Headless Edge installed and removed the PWA. The launch test timed out. Opening the current tab as an app also failed to confirm standalone display. The cause is unresolved. | In a clean desktop Edge profile install from `/app/`, close all tabs, launch from the OS, verify a standalone window and reopen a saved chat offline. Record the result separately from the browser-tab tests. |
| Medium | Messenger's current export labels and encrypted history flow could not be independently verified. | Recheck the guide on an authorized test account. Avoid promising that all encrypted messages appear in the account export. |
| Low | At 360 px the narrow breadcrumb can show part of an ancestor name when scrolled to the current conversation. | The strip scrolls horizontally and the sidebar remains available. Review long multilingual folder names with touch and a screen reader. |

## Verified functionality

The test machine had 16 GB RAM and ran Node 22.15.0 with npm 11.11.0. The Pages build generated 13 Next.js static outputs in the build progress and completed worker bundling and post-processing. The export contained 84 files totaling 2,263,261 bytes. **43 Node tests passed with zero skipped** after building. TypeScript passed. The npm registry audit reported zero known dependency vulnerabilities at review time. Dependency scanning cannot detect application logic errors.

| Environment | Observed result |
| --- | --- |
| Chrome 159.0.8154.113 | Shared browser checks passed. Additional search, selection, sharing, migration, PWA, accessibility, backup and memory checks below. |
| Firefox 161.0 | Shared checks passed using Firefox via WebDriver BiDi. No desktop installation claim. |
| Edge 159.0.4402.55 | Shared checks, installability diagnostics, migration and worker updates passed. Standalone launch unresolved. |
| Mobile simulation | All three at 360 CSS px. Chrome touch emulation at 320 and 360 px included dark mode, search, selection, share preview, bookmarks and offline reload. Separate narrow restore test passed. |

**Shared browser checks.** Imported Android TXT, searched Malayalam, targeted a virtualized message, bookmarked it, imported a ZIP and decoded an inline image. Opened storage and checked sidebar focus, inert background, Escape and focus restoration. Stopped the preview server, reloaded the workspace, opened the bookmark and confirmed its saved state. No unexpected page requests appeared in these flows. The Firefox request listener checked URL and method without inspecting request bodies. No test inspected all OS or browser background traffic.

**Search and sharing.** Chrome exercised recursive folder scopes, global and conversation results, filters, dates, cross-chat navigation, off-screen highlighting, multi-selection and clipboard output. In one run with 105,000 synthetic messages, result counts and first visible matches took 336 ms for `105000`, 168 ms for `message`, 166 ms for 🌻 and 146 ms for `message 99999`. These single runs include UI waiting. Real clipboard fallback passed. The native share test substituted a receiver and inspected the text-only payload. No chat was shared externally.

**Backups and updates to chats.** The large Chrome regression streamed and verified a 69,389,912-byte scoped copy. A 69,507,435-byte library took 2.428 s to export, 2.904 s to verify and 3.481 s to restore. The fresh offline profile retained nested records, import history, bookmarks, message comparisons and media hashes. A temporary browser-managed file handle stood in for the system picker. Node tests cover changed backup contents, invalid references, truncation, unsupported versions, cancellation, simulated quota exhaustion, rollback, repeated messages, overlap confirmation and attachment recovery. Real disk exhaustion and sudden power loss were not forced.

**Offline, install and migration.** Chrome and Edge reported no installability errors. Chrome returned an application target for install and launch through the [DevTools PWA protocol](https://chromedevtools.github.io/devtools-protocol/tot/PWA/). The test removed the temporary installation. A missing shell asset caused an update to fail without displacing the active cache. A complete update waited for the previous client to close. After activation, the old shell was removed and the imported Malayalam message remained readable offline. Native IndexedDB v1 to v4 retained a nested conversation in both browsers. Simulated IndexedDB tests covered v2 transcript upgrade and restore, and v3 search backfill, bookmarks and deletion. There is no new schema in this milestone. The first successful online load is required. Public pages are outside the offline scope. [Installation support varies by browser](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).

## Archive size and peak memory

**Retain the 1 GiB ZIP and cumulative expanded limits.** The near-limit run used about 1.8 GiB of resident browser memory even with one active attachment at a time. This makes a higher cap difficult to justify on constrained devices. An oversized file one byte above the cap was rejected before reading archive data.

| Payload and originals | ZIP bytes | Estimated site growth | UI / worker seconds | RSS baseline → peak MiB | Private baseline → peak MiB | Samples |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 64 MiB · 1 | 67,109,124 | 64.0 MiB | 1.089 / 0.61 | 530.9 → 653.0 | 299.4 → 432.9 | 11 |
| 256 MiB · 4 | 268,436,148 | 256.0 MiB | 2.386 / 1.94 | 520.8 → 938.7 | 295.6 → 737.7 | 23 |
| 1,023 MiB · 16 | 1,072,695,686 | 1,023.1 MiB | 8.687 / 8.09 | 564.4 → 1,827.7 | 295.1 → 1,642.6 | 87 |

The Python harness creates ZIP_STORED files with short transcripts and synthetic binary attachments of at most 64 MiB each. Health showed the expected original count, zero missing, ambiguous or corrupt entries and unsupported previews for the binary files. Times cover opening import through reading Health, with separate app-reported processing time. The latest build ran once per size in fresh Chrome profiles. An earlier near-limit run reached 1,835.0 MiB RSS in 10.430 s.

The sampler adds Chrome process-tree resident set sizes and private bytes about every 100 ms. The baseline is the last sample before opening import. Shared pages can be counted repeatedly and brief spikes can be missed. These are observed process peaks. The harness does not measure the JS heap in isolation, peak memory for restore, or worst-case image decoding, compression and dense transcripts. Storage estimates can lag. The low-memory stop in this test harness is separate from the application's storage preflight.

Keep the 10,000-entry, 8 MiB directory, 128 MiB original, 250:1 expansion, 32 MiB transcript and 250,000-message input limits. Multipart, ZIP64 and encrypted WhatsApp archives are unsupported. Preview warns at 900 MiB of attachments or 9,000 files. This heuristic cannot guarantee a backup fits. The [backup format](backup.md) also limits each JSON member and counts the manifest and 4 MiB media parts.

## Audit findings and fixes

| Area | Changes and evidence |
| --- | --- |
| Data loss | A count-only deletion check could miss changes in another tab. Confirmation now records the reviewed subtree and compares it inside the write transaction. Tests reject replacement, renaming and merge changes. Keep independent exports even with transactional saves. |
| Input safety | Standalone TXT now shares ZIP transcript bounds. Incorrect extensions, oversized ZIPs and unrecognized formats get clearer errors. ZIP validation, CRC checks, storage estimates and extraction bounds remain active. Missing and unsupported assets remain visible in Health. |
| Privacy | Reviewed the paths from local file selection through workers, IndexedDB, rendering, clipboard, sharing and backup. Workspace CSP allows the build's exact inline scripts and local scripts, blocks connections and framing, and restricts media to Blobs. Processing workers have no connection permission. The service worker fetches local shell files. No remote chat processing, external workspace script or analytics endpoint was found. Clipboard, downloads, operating system sharing, browser extensions and device access remain outside application control. |
| Attachments | Imported markup stays inert. Download names replace control and bidirectional override characters and gain a protective suffix outside the allowed extension list. Original content remains unchanged. No malware scanning or transcoding is provided. Opening a downloaded file is a separate risk. |
| Usability | Added guidance to empty and unsupported platform folders, visible errors in the viewer, storage and plaintext backup warnings, and focus management for the narrow sidebar. Adjusted sender and error contrast, link differentiation and stored preference handling. The original design reference remains excluded and its hash test passed. |

**Accessibility.** Chrome axe-core 4.14.1 found no violations with the WCAG 2.0/2.1 A and AA tags after corrections on home, guide index, WhatsApp overview, Messenger guide, library, import preview, search, viewer and storage dialog. Four public samples passed document overflow checks at 320, 360, 768 and 1280 px. Reviewed the narrow home and dark viewer screenshots. Automated sampling cannot certify conformance. Screen-reader navigation, zoom, OS text scaling and long translated content still need hands-on checks.

**Privacy guidance.** Clearing site data, eviction, private browsing or changing origin or profile can remove access. Keep original files and independent backups outside the browser. Backups are **unencrypted**. Anyone with a copy can read them. SHA-256 checks can detect damage but cannot establish authenticity. The host can see requests for site assets. Avoid placing real exports in the project folder or sharing a test profile with a real library.

## Public site and guides

Static checks covered all eight public URLs, distinct titles and descriptions, one H1 per route, internal destinations, canonical and Open Graph URL agreement, sitemap membership and the robots sitemap reference. The workspace has noindex and is absent from the sitemap. Removing unnecessary client scripts from these static pages reduced the following locally measured resource body totals. The interactive workspace retained its runtime.

| Page | Earlier bytes | Candidate bytes |
| --- | ---: | ---: |
| Home | 712,825 | 235,731 |
| Guides | 706,319 | 230,423 |
| WhatsApp | 702,711 | 228,689 |
| Messenger guide | 702,487 | 227,922 |

Chrome navigation and resource timing supplied encoded body sizes on loopback after fonts settled. Home fell by 66.9%. Network compression, caching, real-device timing, Core Web Vitals and indexing on the final domain remain unmeasured.

Checked the [WhatsApp export guidance](https://faq.whatsapp.com/1180414079177245/) and Telegram's [export documentation](https://core.telegram.org/import-export) and [chat export instructions](https://telegram.org/blog/export-and-more). The [Meta help page](https://www.facebook.com/help/212802592074644) blocked automated access. No personal accounts were used. **Only WhatsApp TXT and ZIP chat imports are supported.** Telegram and Messenger folders and export guides help organize external copies. JSON and HTML chat imports remain unavailable. PastChats portable files use the separate restore flow.

## Reproduction

Build and run the Node suite first using [the local build steps](cloudflare-pages.md). Optional browser tools stay in ignored directories. These runners use installed Windows browsers and loopback ports. Adjust executable paths in `tests/readiness-browser.mjs` for other installations. The Chrome selection test overwrites the system clipboard with synthetic text. The install test temporarily installs and removes the local PWA. Omit `--install` to test only migration and worker updates.

```powershell
npm.cmd install --prefix .cache/readiness --no-save --no-fund --no-audit --ignore-scripts puppeteer-core@24.43.1 axe-core@4.14.1
npm.cmd install --prefix .cache/browser-check --no-save --no-fund --no-audit --ignore-scripts playwright-core@1.56.1
node tests/readiness-browser.mjs chrome audit --screenshots
node tests/readiness-browser.mjs firefox
node tests/readiness-browser.mjs edge
node tests/pwa-browser.mjs --install
node tests/pwa-browser.mjs --edge
node tests/search-browser.mjs
node tests/backup-browser.mjs
```

To reproduce the Edge launch issue add `--install` to the Edge PWA command. For the large backup case [generate the synthetic large ZIP](zip-import.md) and add `--large` to the backup command. For memory sampling use Python 3 with `psutil`, free temporary disk space for both ZIP and browser storage and adequate RAM. Run these individually, with no other benchmark running.

```powershell
python tests/measure-browser.py 64
python tests/measure-browser.py 256
python tests/measure-browser.py 1023
```
