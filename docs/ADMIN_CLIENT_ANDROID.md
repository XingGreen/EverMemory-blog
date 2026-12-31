# Client Admin: Static SPA and Android Packaging

The admin can run entirely on the client with no server runtime. It talks to
GitHub directly (Contents API / Git Data API) using a fine-grained PAT stored
on the device, and commits trigger the site rebuild.

## Static client SPA

```bash
pnpm admin:client:build
```

Output: `admin/dist-client/` (gitignored). It contains:

- `index.html` and `admin/index.html` — the SPA entry (`client:only` mount)
- `admin/manifest.webmanifest` and `admin/sw.js` — PWA shell cache
- `admin-config.json` — config values snapshot from `pnpm snapshot`
- the shared `public/` assets

This directory is also the Capacitor `webDir`, so it can be deployed as a
static site (including on the same Vercel project as the blog) or bundled into
an Android app.

## Configuration on first launch

Open `/admin/` (or the installed PWA / Android app). When no token is
configured, `ClientSetup` asks for:

- a GitHub fine-grained PAT with **Contents: read and write** on the repo,
- repository `owner`, `repo`, and `branch` (default `main`).

`configureClient` calls `/user` to verify the token before persisting it to
`TokenStore` (`localStorage` in the web build) and repository coordinates to
`localStorage` (`evermemory.admin.repo`). A non-secret marker cookie
`evermemory_admin_client` lets the server-rendered shell render without a
session; the static SPA does not need it.

## Android packaging (requires local Android SDK + JDK)

Capacitor packages are intentionally not installed in this repo so `pnpm
install` stays lean and checks stay green. On a machine with the Android SDK:

```bash
pnpm add -D @capacitor/cli @capacitor/core @capacitor/android
pnpm admin:client:build
npx cap add android
npx cap sync android
npx cap open android
```

`capacitor.config.ts` sets `webDir: "admin/dist-client"` and
`androidScheme: "https"`.

### Token storage on Android

`src/lib/admin-client/auth/token.ts` defines a `TokenStore` interface; the web
build uses `LocalStorageTokenStore`. For Android, replace the store with a
Keystore-backed implementation (e.g. a Capacitor secure-storage plugin) so the
PAT is kept in the Android Keystore instead of WebView localStorage. This step
needs the native plugin and an Android build environment and is not wired up
in this repo.

## Known limits in client mode

- Private-repo images: preview rewrites relative image `src` to
  `raw.githubusercontent.com`, which cannot send an Authorization header on
  `<img>` requests, so private-repo images will not load in preview.
- Secrets management, sync workbench and session management are hidden in
  client mode because they depend on server-side/platform APIs.
- Runtime-marked config items are written back to the repository TS source
  (no KV overlay), so they take effect after the site rebuild.
