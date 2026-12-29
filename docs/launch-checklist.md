# PastChats 0.1.0 beta · public launch checklist

**Decision — hold public launch.** Phase 10 is a local release candidate. Deployment, a domain change and search indexing each require the owner’s approval. No release tag is implied. Search exclusion provides no access control.

## Candidate evidence

- [x] Built the unlisted static package from the current workspace. The release identifier is the offline cache name recorded in [implementation history](../IMPLEMENTATION-HISTORY.md). Recheck it after any rebuild. Do not upload the project tree, test fixtures or the production `out` folder as a beta.
- [x] Checked privacy, terms, compatibility, help and release notes, plus the four platform pages and guides. Public pages ship without JavaScript. Confirmed beta headers, noindex metadata and sitemap exclusion.
- [x] Checked synthetic standalone files and ZIPs, selected imports, search, media, bookmarks and verified restore on all four platforms. Compared original and restored message and attachment hashes and checked for unexpected application requests.
- [x] Exercised narrow portrait and landscape layouts, touch controls, keyboard resizing, offline guides and navigation. Ran automated accessibility checks. Emulation cannot verify phone gestures or assistive technology.
- [x] Tested Chrome, Edge and Firefox tabs. Rehearsed a failed worker update, cache repair, successful update and database migration in Chromium browsers.
- [x] Confirmed installed standalone display, the migrated library and offline reload in temporary desktop Chrome and Edge profiles with windowed launch explicitly selected.
- [x] Rehearsed [moving a library](domain-migration.md) between two loopback hostnames. Verified the empty destination, restored library, offline reopening and a second backup from the original.

## Before wider distribution

- [ ] Record the reviewed commit, artifact hash, intended address, release owner and a known-good rollback artifact. After rebuilding, repeat the candidate checks below. Keep test archives out of the package.
- [ ] Complete the [physical phone checklist](physical-device-checklist.md) for Android Chrome and iPhone Safari, both tab and Home Screen. Use synthetic files and the same hostname for updates. Record browser and OS versions. Check whether the two launch modes see the same library, including after an update. Try sharing and cancellation, screen readers, file pickers, multiple JSON parts, media, offline reopening and recovery after interruption.
- [ ] Confirm installed desktop window behavior using the ordinary browser install UI. Record whether the result is a shortcut, tab or standalone window. Check the library again after restarting.
- [ ] Confirm current export menu names and file structures on the original platforms, including Meta Accounts Center and secure storage variants. Correct the guides if needed.
- [ ] Have the owner review privacy and terms, actual host logging and any added analytics, public issue reporting and an appropriate private contact route for sensitive reports. Review applicable legal requirements before publishing. Never solicit chat exports for support.
- [ ] Resolve or explicitly assess all findings. Stop for data loss, exposed content, unreadable archives, blocked imports, broken restore, persistent crashes or inaccessible critical tasks.

## Approved deployment and migration

- [ ] Follow the [Pages procedure](cloudflare-pages.md) only after approval. Verify HTTPS, canonical URLs, redirects to `/app/`, security headers, worker scope, cache behavior, icons, manifest and 404s on the intended host. Keep the beta unlisted. Confirm each public page still serves noindex until indexing is separately approved.
- [ ] Repeat all four imports, search, media, bookmarks, backup and restore against the deployed candidate using disposable profiles. Check offline and online updates from the preceding version. Verify the downloaded artifact matches the intended release.
- [ ] Before any hostname change, display the [migration notice](domain-migration.md) on the old site. Keep both workspaces accessible. Test transfer with synthetic chats on the actual origins, then verify the source still exports. Do not redirect the original workspace away from its local storage.
- [ ] After explicit public launch and indexing approval, check production metadata, robots and sitemap on the final address. Keep `/app/` excluded. Check the beta separately. Repeat phone checks, measure performance on real networks and monitor public feedback without collecting conversation content.
- [ ] If a critical problem appears, stop distribution, keep the old site available and verify database compatibility before reverting. Protect local libraries and retain backups from both addresses. Never advise clearing site data as a first response.

## Repeat local checks

Use Node 22, the installed browsers and the optional local test dependencies described in [release readiness](release-readiness.md). Set `SITE_URL` to the approved beta origin for the build. These commands run locally. The desktop installation checks use disposable profiles and temporarily open app windows. The search test copies synthetic text.

```sh
npm run build:beta
npm run typecheck
npm test
node tests/candidate-browser.mjs
node tests/readiness-browser.mjs chrome audit --staging
node tests/readiness-browser.mjs firefox smoke --staging
node tests/readiness-browser.mjs edge smoke --staging
node tests/pwa-browser.mjs --install --desktop
node tests/pwa-browser.mjs --edge --install --desktop
node tests/launch-browser.mjs
node tests/critical-ux-browser.mjs
node tests/library-ux-browser.mjs
node tests/reader-ux-browser.mjs
node tests/reading-browser.mjs
node tests/polish-browser.mjs
node tests/empty-conversation-browser.mjs
node tests/import-safety-browser.mjs
node tests/navigation-browser.mjs
node tests/mobile-library-browser.mjs
node tests/search-browser.mjs
node tests/backup-browser.mjs
```
