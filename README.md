# Top Realtors Cypress TX

An Astro/TypeScript website for RealtorsCypressTX.com, built from the Site-Bootstrap-ADM foundation at `916df29d7410b4a9a5048ed69819b5da448a2ecf`. It has a directory homepage, eight source-linked profiles, Terms, Privacy and a custom 404 page. The site calls Lippincott “Our #1 choice.” It appears in the hero feature card and first in the directory. Paid-placement language appears in exactly two places: the Terms page and the “Sponsored listing” badge on Lippincott’s homepage directory row. Nowhere else. Other profiles are alphabetical. “Our #1 choice” is the publisher’s editorial selection, not a HAR rating or calculated performance ranking. Named HAR survey snapshots retain platform, count, subject, check date and individual scope.

This branch replaces the earlier Python export pipeline. Astro content collections validate Git-backed JSON and native Astro layouts/components render the site. No CMS service, forms, accounts, lead backend, tracking or third-party font requests are selected. The approved responsive design and licensed photo copies are preserved.

## Work locally

Use Node 24.19.0 and npm 11.9.0 (`.node-version`, `packageManager` and the lockfile).

```sh
npm ci
npm run dev            # Astro dev server on 127.0.0.1:4321
npm run verify         # check, lint, format:check, test, build
npm run test:e2e       # Playwright against built preview (or E2E_BASE_URL)
npm run test:mutation  # scoped Stryker run
npm start              # serve the build with the Node server (PORT, HOST)
```

`build` prerenders every page into `dist/client`, builds Astro's standalone Node adapter into `dist/server`, writes the commit marker `dist/client/build.json` and checks every local reference/metadata/source contract. A source archive without Git requires `BUILD_COMMIT=local npm run build`. Playwright needs Chromium (`npx playwright install chromium`, or `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`); set `E2E_BASE_URL=http://127.0.0.1:8082` to test a running container.

Edit profile facts in `src/content/realtors.json`, rated-agent snapshots in `src/content/ratings.json`, shared identity/indexing in `src/content/site.json`, templates in `src/components`, `src/layouts` and `src/pages`, and styles in `src/styles/site.css`.

## Hosting

The multi-stage Dockerfile builds with Node, then runs `node scripts/serve.mjs` on a Node 24.19.0 slim image with production dependencies only, as the unprivileged `node` user on port 8080. The server wraps the standalone adapter with the rules in `scripts/lib/hosting.mjs`: security headers and cache policy on every response, genuine 404s, `/healthz` (200 with the built homepage, 503 when it is missing) and `/build.json` with the supplied source SHA. Docker builds require `--build-arg SOURCE_COMMIT=<full SHA>` (or `local` for a disposable image).

See the [Coolify runbook](docs/coolify.md), [routes](docs/routes.md), [environment registry](docs/environment.md), [release runbook](docs/release-runbook.md), [verification evidence](docs/verification.md), [plan](docs/project-plan.md), [bootstrap requirement map](docs/bootstrap-tasks.md) and [invariants](docs/testing-invariants.md). The canonical origin is `https://realtorscypresstx.com`; profile URLs end in `.html`. Indexing is enabled for the authorized public launch; changing it requires a source change and rebuild. [ATTRIBUTION.md](ATTRIBUTION.md) preserves photo provenance.

## License

Top Realtors Cypress TX is licensed under the [PolyForm Shield License 1.0.0](LICENSE).
Commercial use is permitted when it complies with that license. For uses not
permitted by PolyForm Shield, see [commercial licensing](COMMERCIAL.md).
Third-party components and the photos credited in [ATTRIBUTION.md](ATTRIBUTION.md) keep their own licenses.
