# Cloudflare Pages setup

Before changing hostnames, follow the [library migration checklist](domain-migration.md). Keep the original workspace reachable. Check that `/app/sw.js` sends `Service-Worker-Allowed: /app` and test offline navigation to the slashless alias as well as `/app/`.

This repository prepares a static site. No Cloudflare project, DNS record, deployment token or public release was created during Milestone 6. A preview URL can also be public. Wait for approval before connecting a repository that could start automatic builds, uploading files or changing DNS.

## Public beta

The public site uses the separate `pastchats` Pages Direct Upload project. Set `$env:SITE_URL = "https://pastchats.pages.dev"` and run `npm.cmd run build:pages`, `npm.cmd run typecheck` and `npm.cmd test`. Package only the contents of the root `out/` directory with `_headers` and `index.html` at the ZIP root. Check that robots.txt points to the public sitemap, all listed pages have matching canonical URLs and the workspace remains excluded via both HTML and HTTP headers.

## Original unlisted beta

The [original beta](https://pastchats-beta-e7wic9tkwx.pages.dev/) uses a separate Cloudflare Pages Direct Upload project. It remains accessible with indexing disabled. Keep this hostname working without a redirect so users can open and export their original libraries.

1. Find the stable project hostname in the Cloudflare Pages dashboard. Use that address consistently for testing. A different deployment hostname opens separate browser storage.
2. Set the PowerShell environment variable `$env:SITE_URL` to the full HTTPS origin. Run `npm.cmd run build:beta`, `npm.cmd test` and `npm.cmd run typecheck`. The build prints a new local package directory and does not upload anything.
3. Inspect the package's `out/` folder under `.cache/staging/`. Verify that `_headers` contains a global `X-Robots-Tag` with `noindex`, the HTML pages contain noindex metadata, and no sitemap, chat exports, credentials or test fixtures are present. The root-level `out/` is a separate, indexable export.
4. For an approved update, use the project's **Create deployment** action. Upload the package's static files with `index.html` and `_headers` at the ZIP root. The project uses its own default Pages hostname without a custom domain or Git integration. A push to the code repository does not update the beta.
5. Check the homepage, each guide and platform page, workspace, worker scripts and manifest from a clean signed-out profile. Confirm indexing headers, CSP, secure routing and a 404 for the sitemap. Verify the offline reload with synthetic data. Direct new users to the public project.

The original beta allows crawling in `robots.txt` so search engines can read the [noindex directive](https://developers.google.com/search/docs/crawling-indexing/block-indexing). Cloudflare applies [custom response headers](https://developers.cloudflare.com/pages/configuration/headers/) to the static files. These directions depend on crawler compliance and do not restrict who can open the site.

## Alternative private staging procedure

Run these commands from the repository after installing dependencies. They build and serve only on this computer. The reserved test hostname is for local metadata checks.

```powershell
$env:SITE_URL = "https://beta.pastchats.example"
$env:NEXT_TELEMETRY_DISABLED = "1"
npm.cmd run build:staging
npm.cmd test
npm.cmd run typecheck
npm.cmd run preview:staging
```

Open [the local staging workspace](http://127.0.0.1:3170/app/). Use a disposable profile with synthetic data. `scripts/stage.mjs` makes a fresh ignored `.cache/staging/v0.1.0-<id>/` directory. Its `out/` is the staging artifact. The adjacent Wrangler file is a copy of `wrangler.staging.toml`. Only that artifact should be considered for a private preview. The repository root `out/` is the ordinary export used for comparison. The `latest` file names the most recently completed staging package.

The staging copy removes the public sitemap, disallows crawling and adds a global `X-Robots-Tag: noindex, nofollow, noarchive` without changing the workspace CSP or the offline shell. **These directives do not restrict access.** [Cloudflare previews](https://developers.cloudflare.com/pages/configuration/preview-deployments/) are public by default. Cloudflare Access for preview deployments does not cover the main Pages hostname or custom domains.

### After explicit private staging approval only

1. Create or select a separate Direct Upload project for staging, provisionally named `pastchats-staging`. Confirm its production branch is different from `beta`. Keep production empty. Avoid Git auto-deployments and custom domains. Never publish the test build on the project root.
2. Before uploading PastChats, enable the project's preview access policy under Settings → General. Allow only assigned testers. Confirm coverage of both immutable preview URLs and the branch alias. If access cannot be configured first, keep the candidate local.
3. Rebuild with `SITE_URL` set to the actual protected HTTPS branch alias. Inspect the staging copy for unexpected files and run the suite again. Use [Cloudflare's Direct Upload preview procedure](https://developers.cloudflare.com/pages/get-started/direct-upload/) from the generated staging directory, explicitly targeting `--project-name=pastchats-staging --branch=beta` and its `out` directory. Stop if either name or the destination environment differs from the approved settings. The build scripts never invoke a deploy command.
4. In an unauthenticated fresh profile, confirm both preview URLs challenge or deny access to the home page, workspace, workers and assets. Confirm the project root exposes no app. In an approved profile, verify headers, service worker activation, an offline reload and a later update after Access session renewal. Verify `/sitemap.xml` is absent and no external scripts are injected. Use the stable branch alias throughout [physical device testing](physical-device-checklist.md).
5. Access authenticates testers at the hosting layer. It has no access-control effect on a previously installed offline copy or exported ZIP. Use synthetic data, tell testers about Access identity processing and remove test-only site data from dedicated profiles on exit. Revoke tester access and retire old previews at the end of the beta.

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

1. Verify HTTPS and the canonical hostname. Check the final URLs for `/`, `/guides/`, each platform and guide, `/app`, `/app/`, `/app/index.html` and a missing file. Workspace aliases must resolve to the protected document. A missing worker must return an error. For the unlisted beta, confirm the sitemap returns 404 and every page sends noindex in the HTML and HTTP response. Keep the workspace out of any future public sitemap.
2. Inspect the final HTML response for `/app/`. Confirm noindex, no-cache, no-referrer, nosniff, denied framing and the build's CSP with script hashes and blocked connections. Check that workers are served as JavaScript, processing workers have no network permission, and `/app/sw.js` revalidates with same-origin fetch enabled. Inspect the manifest content type, icons and fingerprinted asset cache headers. Look for CSP errors and unexpected resources.
3. With a clean test profile and **synthetic data only**, import a media ZIP from each of the four platforms, check standalone TXT and JSON, search, bookmark, back up the full library and restore to a second profile. Confirm requests contain no queries, names, media or message text. The host still sees ordinary requests for the website and application assets.
4. Install where available, go offline after the worker controls the page, reopen `/app/` and verify data. Check an update with an old tab open, then close every workspace tab and installed window and reopen. Test physical phone storage pressure, touch controls and download destinations before broad release. See the [release checklist](release-readiness.md).

## Recovery

Keep the previous complete static artifact and record the schema and backup format each build understands. A hosting rollback replaces site assets only. Old clients may keep the previous shell until they close. Confirm the older build can open the current database before rolling back. Otherwise prepare a compatible forward fix. Never clear site data as an update workaround. A different hostname, protocol, port or browser profile opens a different library. Before any origin change, verify an independent unencrypted backup in a separate test profile and keep original exports.
