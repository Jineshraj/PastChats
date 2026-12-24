# Instagram direct messages

See the [Instagram export guide](https://pastchats-beta-e7wic9tkwx.pages.dev/guides/instagram/) or [compare supported formats](beta.md).

## Request the export

1. In Instagram settings, open Accounts Center or Meta Account. Under **Your information and permissions**, choose **Export your information**. Select your Instagram profile and export to your device. Labels may vary. See [Instagram Help](https://srt.facebook.com/help/instagram/181231772500920).
2. Choose **Messages** and **JSON**. Leave unrelated categories unchecked. Choose a date range and media quality, start the export and download it when ready. Use a private folder outside the project.
3. Keep the original ZIP. A common layout is `your_instagram_activity/messages/inbox/<thread>/message_1.json` with adjacent media folders. Older archives can start at `messages/`. See [sample directory and media reference](https://dmredate.exportutil.com/instagram-dm-photo-dates).

## Import in PastChats

- **One conversation without media** — select all its numbered JSON parts together, including `message_1.json`. Choose files from a single thread directory. If two conversations have identical names and participants and lack IDs, the importer cannot reliably distinguish them.
- **Multiple conversations or attachments** — select one ZIP with the original folder structure. Pick the conversations you want. Only selected threads and referenced media are saved. Photos, videos, voice notes, stickers, GIFs and files depend on what the export contains. Reels, stories and shared posts can be links only. PastChats never downloads their content.
- **App choice** — select Instagram if prompted. Messenger and Instagram can use identical message JSON. Use separate exports for each app. Review the destination, names, dates, missing files and possible legacy text repairs. Turn off repair to compare the original characters. Confirm the preview. Each import creates new conversations.
- **Time** — the viewer, preview, search, bookmarks, copied timestamps and calendar use the viewing device’s timezone. Reload after changing timezones. A message near midnight can appear on another day on a different device. Portable backups retain the original instant. This does not identify the sender’s timezone.

## Limits and verification

- Combined JSON is limited to 32 MiB and 250,000 messages **before selection**. ZIPs are limited to 1 GiB on disk and expanded, 10,000 entries and 128 MiB per file. Smaller exports are safer on phones. Keep independent copies. Browser storage can be erased and portable backups are unencrypted.
- HTML exports, older flat `messages.json` arrays, encrypted downloads, split ZIP volumes and multiple independent ZIP files in a single selection are unsupported. The importer flags gaps between numbered parts but cannot infer a missing final part. Missing media stays marked. Unknown message types may display a placeholder. Interactive effects and disappearing content cannot be reconstructed.
- The [synthetic tests](../tests/instagram.test.mjs) cover format detection, multipart messages, Unicode, reactions, links, file boundaries, local date filters and a backup round trip. The [browser checks](../tests/instagram-browser.mjs) exercise the picker, galleries, mobile viewer, calendar, search and bookmarks. No personal export is included.
