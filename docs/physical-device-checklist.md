# PastChats v0.1.0 beta · physical phone checklist

Run the complete checklist separately on Android Chrome and iPhone Safari. Repeat the essential flows from a Home Screen launch where available. Desktop touch emulation does not satisfy a physical test. Mark each result **pass**, **fail**, **blocked** or **unavailable**, with a short note.

| Run details | Android | iPhone |
| --- | --- | --- |
| Tester alias, date and build ID | Pending | Pending |
| Phone model, OS and browser version | | |
| Free storage before and after, in MiB | | |
| Browser tab and installed app tested separately | | |
| Stable beta hostname confirmed (yes/no) | | |
| Findings and issue IDs | | |

## Before testing

- [ ] Use the **stable beta URL** supplied directly by the project owner. Confirm it opens without sign-in. Keep the address out of public feedback. Use the same hostname for both builds in an update test. A deployment-specific URL opens a different browser storage origin.
- [ ] Use a disposable browser profile or a test phone without personal library data. Use synthetic files only. Keep the device passcode, privacy settings and existing data intact. Stop if a test would overwrite a real backup or clear personal site data.
- [ ] From the repository root run `node tests/phone-fixtures.mjs` with dependencies installed. Transfer the resulting local `.cache/phone-fixtures-…` folder with [synthetic inputs](../tests/fixtures/) for all four platforms. Keep the two sets of numbered JSON files in separate folders. Keep ZIPs intact. Do not open the HTML sample in a separate application.
- [ ] Record the initial library count and free space. Choose a local file destination and check cloud sync settings. Do not use a personal messaging thread to try sharing.

## Device-specific checks

| Android · Chrome | iPhone · Safari |
| --- | --- |
| [ ] Select TXT and ZIP through the Android document picker. Check Downloads and the chosen storage provider. | [ ] Choose TXT and ZIP from Files. Check that Files passes the ZIP intact and confirm the download destination, preferably On My iPhone. |
| [ ] Use Install app or Add to Home screen where offered. Record whether the result is a standalone app or a shortcut. | [ ] Use Share → Add to Home Screen where offered. Record whether it opens independently and whether tab and Home Screen libraries are shared. |
| [ ] Test Android Back with the sidebar, preview, full-screen photo and search open. Record unexpected exits or a lost preview. | [ ] Check swipe-back, safe areas, bottom toolbar, landscape rotation, keyboard dismissal and the edge of every dialog. |
| [ ] Check TalkBack focus order, large fonts and dark theme. | [ ] Check VoiceOver labels, increased text size, zoom and dark appearance. |

## Shared functional checks

- [ ] Load `/app/` online. Confirm that onboarding explains storage loss and unencrypted backups. The picker should show size and memory guidance before selection. Cancel an import and confirm the count is unchanged.
- [ ] Create a nested WhatsApp folder. Import `android.txt` there. Expect six entries over 18–19 June 2025, including one system notice. Search for **നമസ്കാരം** and **🌻**. Check the multiline message and family emoji. Reload and reopen.
- [ ] Import `ios.txt`. Expect four entries over 30–31 December 2024. Verify the multiline reply, system event, Arabic sender and clock with seconds. Change perspective and switch it back.
- [ ] Select `ambiguous.txt`. Confirm automatic import waits for a date choice and the two overrides change the range. Review `malformed.txt` warnings and retained content. A transcript with no valid timestamps must leave the library unchanged.
- [ ] Import `Android.zip`. Verify two messages with an inline photo. Import `Family.zip`. Check Health, the missing file, ambiguous duplicate, corrupt file, omitted media and unsupported playback. Try image zoom, audio, sticker and video. Record codec differences. Text containing script tags must display literally. Link previews and the HTML file must not load remote resources.
- [ ] Search globally, in a folder and within a chat. Check sender, date and type filters, next/previous, jump to date and bookmarks. Rotate the device. Keep the input, results, current message and dialog actions reachable with the keyboard visible.
- [ ] Select two messages. Inspect the text-only share preview with and without sender and time. Open the native share sheet, then cancel without sending. If unavailable, verify the clipboard fallback using a disposable local note. Record any clipboard prompt or sync warning.
- [ ] From **Message actions**, share one synthetic message into a disposable local note. Check that cancelling leaves the clipboard alone. Deny clipboard access and verify that text can be selected and copied manually.
- [ ] In a long conversation, turn on **Focus**, enlarge the text, rotate the phone and exit focus. Switch chats, return and refresh offline. Check that the saved message is still visible. Test the back arrow and action sheet near both screen edges.
- [ ] Save an individual, folder and library backup under distinct names. Verify each file exists outside browser storage and retains the `.pastchats.zip` suffix. Verify a backup before restoring into a fresh test profile or onto the other test phone. Compare message counts, bookmarks, media, nested folders and Health. Check both Android → iPhone and iPhone → Android.
- [ ] Try an ordinary chat ZIP in Restore. Expect an error and no new records. Cancel a valid restore before completion. Confirm the prior library is still intact after reopening. If the save already completed, record the outcome.
- [ ] Reimport a transcript into its existing chat. Check overlap counts, the default to keep repeats and the opt-in skip option. Check that a cancelled merge leaves the old conversation unchanged.

## Telegram

- [ ] Import `result.json`. Check seven messages in Notes, a formatted Malayalam greeting, a reply and a missing file. In a new folder select only Notes in `Telegram.zip`. Check that the image and local note are available, the embedded link is searchable, and Skip me is absent.
- [ ] Open the synthetic voice note in Audio. The incomplete stream should fail on playback. Retry, download the original, check Health, close and reopen. Confirm the failure did not increase the stored flag count.

## Messenger

- [ ] Select both numbered JSON files from the Messenger folder. Confirm the mobile file picker allows multiple files, or try a single ZIP. Check UTC dates, original and repaired text, reactions and participant names.
- [ ] Choose two Messenger conversations from a synthetic ZIP. Leave a third unchecked. Check that only the chosen chats and referenced files appear. Reopen offline, then verify bookmarks and reactions on restore in a disposable profile.

## Instagram

- [ ] In a disposable profile, check that existing chats survive the update and Instagram appears once. Select two numbered parts from one synthetic thread. Choose Instagram if asked. Confirm the message count and original text option.
- [ ] Select a single thread from a multi-chat ZIP. Check media, links, reactions, a local midnight boundary and a date jump. Confirm the unselected thread is absent. Test search, saving a bookmark, offline reload and portable restore on both devices.

## Offline, resource pressure and updates

- [ ] Open the sidebar and wait for **Ready offline at /app/**. Close the tab and enable airplane mode with Wi-Fi off. Test bookmarks for `/app`, `/app/` and `/app/index.html` and confirm all reach `/app/`. Check the **Offline** connection label and in-app export help. Reopen the workspace from history and separately from the installed icon. Verify search, bookmarks, local TXT import, backup and restore. Public guides need connectivity.
- [ ] Start with small synthetic inputs. If there is adequate space, try the optional 64 MiB [large fixture](zip-import.md) generated on a computer. Time preview, confirmation, backup and restore separately. Record memory warnings, tab reloads, browser crashes and storage change. Never fill a personal phone or assume the desktop 1 GiB ceiling is a safe target.
- [ ] Cancel a larger save during extraction. Repeat with the app backgrounded or the screen locked. On return, expect the previous state or one complete committed conversation. Look for empty placeholders, duplicate additions and missing original files.
- [ ] Reconnect. With a second approved beta build available, retain an old tab with a synthetic preview open. Revisit `/app/` in a second tab. On a build with the new indicator, check the sidebar dot and **Update ready** instructions without losing the preview. Finish or cancel the import, then close all tabs and installed windows and relaunch on the same origin. Confirm the new build is served and the old library, search results and bookmarks survive. Repeat offline.
- [ ] With permitted device inspection tools, inspect application requests for unexpected destinations or message and search content. Distinguish site asset loads, update checks and intentional guide visits. Do not attach cookies, access tokens, raw network captures or real chat screenshots to feedback.
- [ ] On each public guide, jump to Import and File limits with large text enabled. Check that the heading is readable and Open library takes you to the matching platform. Confirm that the offline guide remains available in the workspace. Open the Help and feedback questions and check focus order with the phone’s screen reader.
- [ ] Restore previous connectivity and accessibility settings. Remove only temporary test data and synthetic downloads from the disposable environment.

## Transfer and reporting

- [ ] If two approved test addresses are available, rehearse the [site address change](domain-migration.md) with the synthetic four-platform library. Verify downloads, restore, original library access and offline relaunch on the new address. Record whether the Home Screen shares the browser's storage.

| Launch check | Android tab | Android installed | iPhone tab | iPhone installed |
| --- | --- | --- | --- | --- |
| File selection, imports, search and galleries | Pending | Pending | Pending | Pending |
| Keyboard, gestures and screen reader | Pending | Pending | Pending | Pending |
| Share cancellation and fallback | Pending | Pending | Pending | Pending |
| Backup download, restore and playback retry | Pending | Pending | Pending | Pending |
| Offline restart, waiting update and storage pressure | Pending | Pending | Pending | Pending |
| Library transfer between addresses | Pending | Pending | Pending | Pending |

Record the device, build, tab or installed mode, fixture, exact steps, expected and actual result, reproduction rate and any workaround. A reproducible data loss, content disclosure, inaccessible workspace, broken restore or persistent crash blocks broader beta distribution. Retain a known-good test backup for diagnosis. Both physical runs are pending.
