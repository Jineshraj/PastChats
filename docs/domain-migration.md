# Moving a PastChats library to another site address

## Notice to show before a move

> **Keep your chats when you switch sites.** Your library stays in the browser profile where you imported it. The new address will start with its own library. Before you switch, open **Backup & storage** here, choose **Full library** and save a backup. The ZIP is unencrypted. Keep it private. At the new address, choose **Restore backup**, check the counts and select **Restore copies**. Keep your old library and the ZIP until you have checked your chats and files.

## Transfer and verify

1. Open the original address ending in `/app/` in the same browser profile or installed app. Check the platform folders. If the library looks empty, check the exact hostname, profile and Home Screen app before doing anything else. Avoid clearing site data, uninstalling or resetting the browser. An empty library at a new address tells you nothing about the old one.
2. Finish imports and edits. In the sidebar select **Backup & storage → Full library → Back up full library**. Check that the completed `.pastchats.zip` file is present outside browser storage. Use a private destination and check whether it syncs. Do not upload it to a support ticket. Keep the original exports too.
3. If the full library exceeds [backup limits](backup.md), save separate, non-overlapping folders or conversations. Record what each file covers. Include loose chats and empty folders. Each scoped backup carries its ancestor folders. Restoring several files can create repeated folder paths with suffixes.
4. Verify the new address with the site owner. Open its `/app/` in the browser or installed app where you want to read your chats. On a phone, check the library from that exact launch method. Allow room for both libraries and the ZIP.
5. Select **Restore backup** on the welcome screen or in **Backup & storage**. Select the intact ZIP. Check the verified date, chat, message, file and bookmark counts and space estimate. SHA-256 detects changed contents but cannot establish who made a file. Only restore your own trusted copies.
6. Choose **Restore copies** once per file. Existing chats stay in place. Repeating a restore creates additional copies. If validation, storage or saving fails, keep the original library intact, compare counts and retry with a known-good backup and enough space.
7. Compare folders, bookmarks, old and recent messages and media against the original. Test search and downloads. Wait for **Ready offline** and reopen the new workspace offline. Update bookmarks and installed shortcuts after checking the new library. Keep an independent backup. Appearance and reading positions may need to be reset.

## Release checklist

- Before announcing a switch, verify the new HTTPS host, worker headers, import and restore compatibility and indexing policy. Publish the notice at the old address while it still serves a working workspace. Give people time to reopen cached versions and see it.
- Keep both addresses operational throughout the transition. Avoid a blanket redirect or hostname rewrite that would strand old local storage. Scheme, host and port form the storage origin. There is no automatic transfer or server-side recovery.
- Rehearse with synthetic data on two distinct origins. Check that the new library starts empty, restores independently, and the old library can still create a backup. Test both Home Screen and browser use on physical phones. Stop the transition if either origin cannot read its own library.
- Keep the old workspace available during rollback. Communicate the recovery route before any retirement. A rollback does not merge two libraries. Back up any changes made at either address separately.

This is a preparation checklist. It does not schedule a move, redirect a site or change search indexing.
