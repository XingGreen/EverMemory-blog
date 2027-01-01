# Architecture

Technical overview of the codebase. Collaboration rules live in
[`AGENTS.md`](../AGENTS.md); project usage lives in [`README.md`](../README.md).

## Overview

An Astro 7 + Svelte 5 personal blog with a built-in admin dashboard.

- Posts are Markdown / MDX files in `src/content/posts/`.
- Frontend pages are prerendered at build time.
- The admin dashboard is a separate Astro application under `admin/` with its own build
  and deployment. It serves `/admin`, `/login`, `/setup` and `/api/admin/*` on the server
  adapter, so rebuilding the site never takes the running dashboard offline.

## Commands

| Command | Purpose |
| :--- | :--- |
| `pnpm dev` | Starts icons watch, site dev at `http://localhost:4321`, and admin dev at `http://localhost:4322` |
| `pnpm admin:dev` | Admin dev only, at `http://localhost:4322` |
| `pnpm admin:build` | Production build of the standalone admin (`--root admin`) |
| `pnpm admin:client:build` | Static client SPA with `base: "/admin/"`; emits `public/admin/` (site deployment) and `admin/dist-client/` (Capacitor `webDir`) |
| `pnpm admin:start` | Run the Node standalone admin build |
| `pnpm build` | Full production build of the public site |
| `pnpm preview` | Preview the production build |
| `pnpm check` | `astro check` for types and templates |
| `pnpm type-check` | `tsc --noEmit --isolatedDeclarations` |
| `pnpm lint` | Biome check with auto-fix |
| `pnpm format` | Biome format |
| `pnpm test` | Vitest in watch mode |
| `pnpm test:run` | Vitest single run |
| `pnpm new-post <filename>` | Scaffold a new post |
| `pnpm icons` / `pnpm lqips` | Regenerate icon and LQIP data |
| `pnpm snapshot` | Regenerate the admin config snapshot |

pnpm is enforced by `preinstall`. Node.js >= 22.

## Architecture

### Astro + Svelte hybrid

- `.astro` components handle static content and layouts.
- `.svelte` components handle interactive UI (search, settings, pagination, admin), mounted
  with `client:load` or `client:visible`.
- Swup provides in-site navigation. `astro.config.mjs` skips `/admin/` and `/login/`, and
  those paths are no longer routes of the site app at all — they belong to the standalone
  `admin/` app.
- In dev, `pnpm dev` starts the admin app on its own origin and the site dev server 302s
  `/admin`, `/login`, and `/setup` page navigations there (`ADMIN_DEV_ORIGIN` overrides the
  target, default `http://localhost:4322`).

### Configuration-driven

All features are toggled through TypeScript files in `src/config/`, exported from the barrel
`src/config/index.ts`. Frequently edited files:

- `siteConfig.ts` — site identity, language, theme, pagination, page switches
- `profileConfig.ts` — author profile and social links
- `navBarConfig.ts` — main navigation and search
- `sidebarConfig.ts` — sidebar layout (`left` / `right` / `both`) and widget ordering
- `commentConfig.ts`, `musicConfig.ts`, `fontConfig.ts`, `licenseConfig.ts`

### Layout system

- `src/layouts/Layout.astro` — HTML shell: head, theme init, metadata, analytics, Swup hooks
- `src/layouts/MainGridLayout.astro` — page grid with sidebars, navbar, wallpaper, footer
- `src/layouts/AdminLayout.astro` — self-contained dashboard shell (no front-end layout,
  styles, or Swup; the admin app imports it through its own `@/` alias)

### Standalone admin app

`admin/` is its own Astro project (`astro.config.mjs`, `tsconfig.json`, `svelte.config.js`)
built with `--root admin`. It owns all admin routes (`/admin`, `/login`, `/setup`,
`/api/admin/*`) and reuses the repo-root `src/` for components, utils, styles, config and
i18n through Vite/TS aliases. `envDir` points at the repository root so both apps read the
same `.env.local`; `publicDir` points at the root `public/` so preview assets and favicons
resolve; `build.assets` is `_admin` so its static files never collide with the site's
`/_astro` when both are served from one origin. `AdminLayout.astro` is a self-contained
shell — it no longer wraps the public `Layout.astro`. The article review that led to
this split is in [`ADMIN_DECOUPLING_REVIEW.md`](./ADMIN_DECOUPLING_REVIEW.md).

The admin app does not register Astro content collections or MDX build integrations.
All admin data is read at runtime so a site rebuild never invalidates a running dashboard:

- **Posts / media / taxonomy / export** — `src/utils/runtime-posts.ts` scans
  `src/content/posts/` when the source tree exists (dev / self-hosted Node), otherwise reads
  Markdown from the configured storage provider (GitHub) with a short cache. Admin APIs no
  longer call `getCollection("posts")`.
- **Config** — `src/utils/admin-runtime-config.ts` reads site/profile/appearance/editor
  config at request time: dynamic imports in dev, `scripts/dump-config.ts --all` in local
  Node production, and the build snapshot overlaid with runtime-saved values on serverless.
  Saving a config item remotely writes a `admin-config-overlay:<key>` record to the persist
  store, so the dashboard shows the new value without redeploying the admin app.
- **Assets** — admin logo/avatar/wallpaper resolve relative `src/assets/...` paths through
  `/api/admin/post-asset/` at runtime instead of `import.meta.glob`.

#### Client-mode admin (static SPA / PWA / Android)

The admin can also run entirely on the client with no server runtime, via
`src/lib/admin-client/`. It is built as part of the site's single deployment
(`pnpm build` runs the `admin-client` turbo task before `astro-build`), emitting
`public/admin/` → `dist/client/admin/` served at `<site>/admin/`, with
`vercel.json` rewrites for SPA deep links. Rebuilding the site replaces static
files only, so no backend process is ever terminated. A fine-grained GitHub PAT
plus repository coordinates are stored on the device; the data layer reads/writes
GitHub through the Contents / Git Data APIs and commits trigger a site rebuild.
`adapter.ts` is the single component entry: when no token is configured it falls
back to the server `/api/admin/*` APIs, so both modes share the UI.
`ClientSetup.svelte` collects and verifies the token before persisting,
`AdminClientRoot.svelte` is the static SPA entry, and `public/admin-config.json`
(from `pnpm snapshot`) supplies config values. `capacitor.config.ts` points
`webDir` at `admin/dist-client`. Full details and why two separate repos were
rejected are in [`ADMIN_CLIENT_ANDROID.md`](./ADMIN_CLIENT_ANDROID.md).

#### Deploying the admin app independently

- **Node (self-hosted)** — `pnpm admin:build` then `pnpm admin:start` from the repository
  root (keeps `process.cwd()` pointing at the repo so `src/`, `scripts/` and `.data/`
  resolve). Configure the same `.env.local` as the site.
- **Cloudflare Workers** — build with `CF_WORKERS=1 pnpm admin:build`, fill in the KV
  namespace id in `admin/wrangler.jsonc`, then deploy with
  `npx wrangler deploy -c admin/wrangler.jsonc`. Give the Worker its own hostname or route
  (`/admin`, `/api/admin`, `/login`, `/setup`, `/_admin`) and forward the public site paths
  from the site Worker/Pages project.
- **Vercel (second project)** — create a second project from the same repository with
  Root Directory `admin`, Install Command `cd .. && pnpm install`, Build Command
  `cd .. && pnpm admin:build`, and Output Directory `.vercel/output` (the Vercel adapter
  writes it under `admin/.vercel/output`). `admin/vercel.json` already sets the Install
  and Build commands; the dashboard still needs Root Directory `admin` and the same
  environment variables as the site (GitHub App, JWT secret, KV REST, Turnstile, etc.).
  Route the admin paths to this project via a reverse proxy or a dedicated subdomain.

Because both apps are built from the same repository, deploy only the project whose inputs
changed: the site project ignores `admin/**` changes and the admin project ignores site-only
changes where the platform supports path filters (Vercel Ignored Build Step / monorepo
settings).

### Content collections

Defined in `src/content.config.ts`:

- `posts` — Markdown / MDX with frontmatter: `title`, `published`, `updated`, `draft`,
  `description`, `image`, `tags`, `category`, `lang`, `pinned`, `author`, `sourceLink`,
  `licenseName`, `licenseUrl`, `comment`, `password`, `passwordHint`
- `spec` — content for the about page, the guestbook, and the friends page custom block
  (`about.md`, `friends.mdx`, `guestbook.md`)

### Key directories

| Path | Contents |
| :--- | :--- |
| `src/pages/` | Public site routes (front end only) |
| `admin/src/pages/admin/` | Standalone admin entry routes |
| `admin/src/pages/login/`, `admin/src/pages/setup.astro` | Admin login and first-time setup (no-session, loopback-only, redirects to `/login/` once configured) |
| `admin/src/pages/api/admin/` | Admin API endpoints |
| `admin/astro.config.mjs`, `admin/tsconfig.json`, `admin/svelte.config.js` | Admin app build config; aliases point at the repo-root `src/` it shares |
| `src/components/` | Domain-grouped components; admin under `src/components/admin/` |
| `src/plugins/` | remark / rehype extensions (Mermaid, PlantUML, KaTeX, GitHub cards, reading time, MDX fallback) |
| `src/i18n/` | `i18nKey.ts`, language files, lookup in `translation.ts` |
| `src/utils/` | Storage, auth, GitHub App, markdown rendering, content helpers |
| `src/constants/` | Generated data (icons, LQIPs, admin config snapshot) |
| `scripts/` | Build-time and maintenance scripts |
| `tests/` | Vitest suites |

### Repository root

Split by whether a fresh clone can rebuild it. Anything not tracked is either generated by a
command or local state that must not be shared.

| Path | Tracked | Contents |
| :--- | :--- | :--- |
| `astro.config.mjs` | yes | Site adapter selection, integrations, i18n, remark / rehype wiring, dev redirect for admin paths |
| `admin/` | yes | Standalone admin app; `admin/dist/` and `admin/.astro/` are ignored build output |
| `turbo.json` | yes | Build pipeline: `icons → lqips → github-cards → snapshot → astro-build → subset-fonts → pagefind` |
| `wrangler.jsonc`, `vercel.json` | yes | Per-platform deployment config |
| `biome.json`, `tsconfig.json`, `vitest.config.ts`, `postcss.config.mjs`, `svelte.config.js` | yes | Toolchain config |
| `pagefind.yml` | yes | Search index settings |
| `_frontmatter.json` | yes | Front Matter CMS schema for the editor extension |
| `public/` | yes | Static passthrough assets |
| `docs/` | yes | Architecture, admin manual, per-feature evaluations |
| `.env.example` | yes | Every key the app reads; `.env*` is ignored **except** this file |
| `dist/`, `.astro/` | no | Build output and generated types |
| `.data/` | no | File backend for sessions and drafts — deleting it logs you out and drops local drafts |
| `.key/` | no | GitHub App private key |
| `.workbuddy-ai/memory/` | no | Project work log and long-term notes |
| `.dsh/`, `.turbo/`, `.pnpm-store/` | no | Tool caches; safe to delete, rebuilt on demand |
| `.examples/` | no | Local prototype HTML (comparison sheets, exported demos) |

### Path aliases

Declared in `tsconfig.json`: `@components/*`, `@assets/*`, `@constants/*`, `@utils/*`,
`@i18n/*`, `@layouts/*` → `./src/<dir>/*`; `@/*` → `./src/*`.
`admin/tsconfig.json` and `admin/astro.config.mjs` declare the same aliases pointing at
`../src/*`, so the admin app imports the shared components, utils, styles and i18n without
duplicating them.

`vitest.config.ts` must mirror these aliases exactly; a missing alias fails resolution.

## Tests

Vitest in a Node environment (`tests/`). 24 files. Coverage focuses on the admin
toolchain, where mistakes are expensive.

**Auth and sessions**

- `auth.test.ts` — JWT signing and verification, tampering, expiry boundaries, token version
  invalidation, missing `sid`, role checks, `requireAuth` 401 branches, cookie flags
- `auth-jwt-secret.test.ts` — secret resolution order and the production guard
- `auth-logout.test.ts` — clearing of the session cookie
- `session-store.test.ts` — registration and expiry, revocation, `touch` throttling,
  `describeDevice`

**Storage and persistence**

- `persist-store.test.ts` — file / KV backends, key validation, breaker behaviour
- `github-commit-files.test.ts` — the single GraphQL commit path, including deletion-only
  batches and error surfacing
- `export-bundle.test.ts` — bundle assembly for export and import
- `zip.test.ts` — the self-built zip writer and reader

**Markdown and MDX preview**

- `remark-mdx-flatten.test.ts`, `mdx-runtime.test.ts`, `mdx-preview.test.ts` — the MD/MDX
  preview channels and the flatten fallback

**Admin shell and configuration**

- `admin-config-snapshot.test.ts` — build-time config snapshot generation
- `admin-path-guard.test.ts` — route and path guarding
- `admin-probe.test.ts`, `admin-secrets.test.ts` — service probing and secret metadata
- `admin-session.test.ts` — session listing and revocation endpoints
- `bootstrap-mode.test.ts` — the first-run `canBootstrap` gate
- `tab-lock.test.ts` — the single-tab route lock
- `audit-log.test.ts`, `alert.test.ts`, `reading-stats.test.ts` — supporting utilities

**Content and safety**

- `taxonomy.test.ts`, `taxonomy-batch.test.ts` — category / tag registry and batch writes
- `turnstile.test.ts` — the optional bot check

Conventions:

- **Test real code, do not mock the subject.** Mock only boundaries (storage backend,
  `.env.local` reads). `tests/helpers/memory-store.ts` provides an in-memory duplex that
  matches `persist-store`.
- **`.astro` / `.svelte` components are not tested.** They need a DOM environment while
  Vitest is configured for `node`.
- **Prove new tests can fail.** Break the guarded branch on purpose and confirm the test
  fails; assertions on the final result alone can pass vacuously.
- `pnpm type-check` reports pre-existing `isolatedDeclarations` errors; the count must not
  increase, and they must not be "fixed" as a side quest.

## Code Style

- Biome enforces tab indentation, double quotes, and the recommended rules.
- `.svelte` / `.astro` files relax `useConst` and `noUnusedVariables`.
- Conventional Commits.

## Verifying style changes

`astro check` does not parse CSS inside `<style>`. Unbalanced braces pass silently until
Vite compiles them. After touching a style block:

1. `npx biome check <files>` — Biome has a CSS parser and reports syntax errors.
2. Check brace balance:

   ```bash
   awk -v s=$(grep -n '^<style>' FILE | cut -d: -f1) \
     'NR>=s {o+=gsub(/{/,"{"); c+=gsub(/}/,"}")} END {print o"/"c}' FILE
   ```

   Both numbers must match.
3. Request the module to confirm Vite compiles it:

   ```bash
   curl -o /dev/null -w '%{http_code}' \
     http://localhost:4321/src/components/admin/X.svelte   # expect 200
   ```

Deleting a style range by line number is high risk: if the range ends before a closing
brace, an orphan `}` remains and `astro check` still reports zero errors.

## Markdown rendering

Any Markdown or MDX rendering must reuse the existing pipeline:

- Rendering: `src/utils/markdown-renderer.ts`, `src/utils/mdx-runtime.ts`,
  `src/utils/mdx-fallback.ts`, and the `/api/admin/preview/` endpoint
- Styling: `.custom-md` in `src/styles/markdown.css` plus the Stylus extensions

Preview splits by file type: `.md` uses the pure Markdown pipeline, `.mdx` runs the MDX
runtime and falls back to the flatten pipeline when compilation fails.

## Drafts in production

The production filesystem is read-only and the build output contains no `src/content`
sources, so a draft (`draft: true`) used to be unreadable and unsavable online. Drafts now
have a second home:

| Operation | Order of resolution |
| :--- | :--- |
| Read | local file → remote repository → `prodpost:<slug>` in persist-store |
| Save | local file when writable → `prodpost:<slug>` (read-only deployments) |
| Restore revision | local file → `prodpost:<slug>` when the snapshot is a draft |

`src/utils/post-draft-store.ts` wraps `persist-store` (Vercel KV in production, files under
`.data/persist` locally). Published posts are untouched: they still save locally and reach
the repository only through the sync workbench. Draft revisions keep using `rev:<slug>:<ts>`
keys, so nothing changes for the history list.

## Music playlist cache

`/api/music/playlists/` serves the whole playlist payload (lists plus track details) from
`persist-store` under `music:playlists:<uid>`, refreshed at most once every 10 minutes. On an
upstream failure it returns the stale record instead of an empty page. The `/music/` page now
makes a single request to this endpoint instead of calling the third-party mirrors N+1 times,
which is what previously risked rate limits.

## Build pipeline

`turbo run icons lqips github-cards snapshot astro-build subset-fonts pagefind`, with dependencies:

1. `icons` — generates `src/constants/icons.ts`
2. `lqips` — generates `src/constants/lqips.json`
3. `github-cards` — caches GitHub repository metadata for `::github` cards
4. `snapshot` — generates `src/constants/admin-config-snapshot.ts` (gitignored)
5. `taxonomy-check` — validates the category/tag registry before the build
6. `astro-build` — the Astro build itself (`cache: false`)
7. `subset-fonts` — production font subsetting (writes into the real site root)
8. `pagefind` — search index written to the real site root

The standalone admin is not part of this chain; it runs its own `pnpm admin:build`
(`astro build --root admin`) after the generated data it shares (`icons`, `snapshot`) exists.

`scripts/site-root.ts` resolves that root (`dist/client`, `.vercel/output/static`, or
`dist`), so font subsetting and Pagefind target the directory that is actually deployed.

LQIP and GitHub card data are committed; the icon table and the admin config snapshot are not —
both are regenerated from source, the icons by `pnpm icons` (also run by `predev`, `precheck`,
`pretype-check`, and the `icons` build task) and the snapshot by `pnpm snapshot`. A name that
does not resolve makes the generator exit non-zero, so a typo fails the build instead of
rendering an empty icon.

## Deployment

The site and the admin are two independent deployments. Both read the adapter from
environment variables:

| Condition | Adapter | Output |
| :--- | :--- | :--- |
| `CF_WORKERS` set | `@astrojs/cloudflare` | `dist/client` + `dist/server/entry.mjs` |
| `VERCEL` set (no `CF_WORKERS`) | `@astrojs/vercel` | Vercel platform output |
| neither | `@astrojs/node` standalone | `dist/` |

`CF_WORKERS` takes precedence. `BASE_PATH` sets `base` and defaults to `/`.

- **Site** (`pnpm build`): prerendered public pages, built from the repository root.
- **Admin** (`pnpm admin:build`): its own output under `admin/dist/` (or platform output
  from `admin/`). A rebuild of the site never touches the running admin, and vice versa.
  The admin build still needs the repository-root `src/`, so deploy it from a full checkout.

Routing the admin in production:

- **Same origin (recommended):** put a reverse proxy / platform rewrite in front of both and
  forward `/admin`, `/api/admin`, `/login`, `/setup` and `/_admin` to the admin service;
  everything else goes to the site. `/_admin` is the admin's static asset prefix, kept
  distinct from the site's `/_astro`.
- **Separate origin:** give the admin its own hostname and point `site_url` / OAuth callback
  URLs at that origin; the admin app is fully self-contained.

`ADMIN_DEV_ORIGIN` only affects local dev: it changes where the site dev server redirects
admin page navigations (default `http://localhost:4322`).

Cloudflare Workers specifics:

- `wrangler.jsonc` must keep `no_bundle: true` and `rules: [{ type: "ESModule" }]`;
  without them wrangler treats the ESM bundle as a Service Worker and rejects every
  `node:` import.
- The `SESSION` KV namespace ID must be created with `npx wrangler kv namespace create SESSION`
  and filled in; the placeholder cannot deploy.
- `turbo.json` must declare `CF_WORKERS`, `VERCEL`, and `BASE_PATH` under the `astro-build`
  task env. turbo 2 runs in strict env mode, so undeclared variables never reach the task
  and the build silently emits the wrong artifact.

Production write behaviour is documented in the README: posts save locally only, pushes and
deletes go through the GitHub App, site configuration and taxonomy are written straight to
GitHub, and secrets are limited to local development.
