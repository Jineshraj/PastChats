# Cloudflare Pages setup

This repository prepares a static site. No Cloudflare project, DNS record, deployment token or public release was created during Milestone 6. A preview URL can also be public. Wait for approval before connecting a repository that could start automatic builds, uploading files or changing DNS.

## Build locally

Use Node 22 and the lockfile. The following PowerShell example deliberately uses a reserved test origin. Never publish its output.

```powershell
npm.cmd ci
$env:SITE_URL = "https://pastchats.example"
$env:NEXT_TELEMETRY_DISABLED = "1"
npm.cmd run build:pages
npm.cmd test
npm.cmd run typecheck
npm.cmd run preview
```

Visit [the loopback site](http://127.0.0.1:3000/) and [the workspace](http://127.0.0.1:3000/app/). The test origin appears in canonical URLs and sitemap entries. It does not receive requests from the archive. Production builds require a bare HTTPS origin without credentials, query, fragment or path prefix. The check catches invalid syntax and common loopback values. Confirm ownership and the exact production hostname separately.

## Settings for an approved release

| Setting | Value |
| --- | --- |
| Service | Cloudflare Pages, static export at domain root |
| Project | `pastchats` proposed in `wrangler.toml`, confirm availability |
| Root | Repository root |
| Build | `npm run build:pages` |
| Output | `out` only |
| Runtime | Node 22 for builds, pinned major in `.node-version` |
| Build variables | `SITE_URL` set to the final HTTPS origin, `NEXT_TELEMETRY_DISABLED=1` |
| Server resources | None. No Pages Functions, bindings or runtime secrets |

Use Cloudflare's [static Next.js instructions](https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/) with this repository's custom build command. Running Next alone skips bundling the three workers, publication cleanup, security headers and the offline shell. Keep output settings consistent with the [Wrangler Pages configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/). The included configuration defines no deployment hook. Confirm the chosen branch contains the reviewed release candidate first.

Use a dedicated origin. The site needs directory indexes, the exported 404 page, normal trailing slash routing and no catch-all rewrite to the home page. Keep third-party analytics, script injection, HTML transforms and cache overrides disabled. Changing any inline script can invalidate its CSP hash. Keep the generated [Pages header rules](https://developers.cloudflare.com/pages/configuration/headers/) in the same artifact as the HTML. Rebuild them together each time.

## Checks on the approved host

1. Verify HTTPS and the canonical hostname. Check the final URLs for `/`, `/guides/`, each platform and guide, `/app`, `/app/`, `/app/index.html` and a missing file. Workspace aliases must resolve to the protected document. A missing worker must return an error. Confirm the sitemap and robots file contain only the intended host and the workspace stays out of the sitemap.
2. Inspect the final HTML response for `/app/`. Confirm noindex, no-cache, no-referrer, nosniff, denied framing and the build's CSP with script hashes and blocked connections. Check that workers are served as JavaScript, processing workers have no network permission, and `/app/sw.js` revalidates with same-origin fetch enabled. Inspect the manifest content type, icons and fingerprinted asset cache headers. Look for CSP errors and unexpected resources.
3. With a clean test profile and **synthetic data only**, import TXT and ZIP, search, bookmark, back up and restore to a second profile. Confirm requests contain no queries, names, media or message text. The host still sees ordinary requests for the website and application assets.
4. Install where available, go offline after the worker controls the page, reopen `/app/` and verify data. Check an update with an old tab open, then close every workspace tab and installed window and reopen. Test physical phone storage pressure, touch controls and download destinations before broad release. See the [release checklist](release-readiness.md).

## Recovery

Keep the previous complete static artifact and record the schema and backup format each build understands. A hosting rollback replaces site assets only. Old clients may keep the previous shell until they close. Confirm the older build can open the current database before rolling back. Otherwise prepare a compatible forward fix. Never clear site data as an update workaround. A different hostname, protocol, port or browser profile opens a different library. Before any origin change, verify an independent unencrypted backup in a separate test profile and keep original exports.
