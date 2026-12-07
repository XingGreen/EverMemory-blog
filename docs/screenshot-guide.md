# Screenshot Guide (headless Chrome / Edge)

Render a page or a local HTML file to PNG so a human can inspect the result. Used when the
visual outcome matters — for example when reproducing a reference UI and comparing it item
by item.

> Note: generating a PNG and reading an image are different capabilities. Screenshots are
> deliverables for human review; do not assume the rendering has been verified by the agent.

## 1. Locate a browser

Chrome, Edge and Chromium all support `--headless=new`. Do not hardcode install paths; resolve
`CHROME_PATH` at run time, or use a binary already on `PATH`:

- Linux: `google-chrome`, `chromium` or `chromium-browser`
- macOS: `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`
- Windows: `chrome.exe` or `msedge.exe`, usually under `Program Files`

Set `CHROME_PATH` when the binary is not on `PATH`.

## 2. Conventions

- Write temporary artifacts outside the repository, for example `${TMPDIR:-/tmp}/blog-screenshots`
  (POSIX) or `$env:TEMP\blog-screenshots` (PowerShell).
- `screenshots/` is gitignored. Never commit screenshots.
- Report the final path to the user; the image is a deliverable.

## 3. Capture a URL

POSIX shell:

```bash
OUT="${TMPDIR:-/tmp}/blog-screenshots"; mkdir -p "$OUT"
"$CHROME_PATH" --headless=new --disable-gpu --hide-scrollbars \
  --window-size=1440,900 \
  --user-data-dir="$OUT/profile" \
  --screenshot="$OUT/shot.png" \
  "http://localhost:4321/"
```

PowerShell:

```powershell
$out = Join-Path $env:TEMP "blog-screenshots"
New-Item -ItemType Directory -Force -Path $out | Out-Null
& $env:CHROME_PATH --headless=new --disable-gpu --hide-scrollbars `
  --window-size=1440,900 `
  --user-data-dir="$out\profile" `
  --screenshot="$out\shot.png" `
  "http://localhost:4321/"
```

Confirm the dev server is running first with `pnpm dev`, and that port 4321 is listening.

## 4. Capture a local HTML file

Use a `file:///` URL with forward slashes.

POSIX shell:

```bash
HTML="$PWD/page.html"
"$CHROME_PATH" --headless=new --disable-gpu --hide-scrollbars \
  --window-size=1440,900 --user-data-dir="$OUT/profile" \
  --screenshot="$OUT/shot.png" "file://$HTML"
```

PowerShell:

```powershell
& $env:CHROME_PATH --headless=new --disable-gpu --hide-scrollbars `
  --window-size=1440,900 --user-data-dir="$out\profile" `
  --screenshot="$out\shot.png" `
  "file:///$(($out -replace '\\','/'))/page.html"
```

## 5. Flags

| Flag | Effect |
| :--- | :--- |
| `--headless=new` | New headless mode |
| `--window-size=W,H` | Viewport; `--screenshot` crops to it |
| `--hide-scrollbars` | Avoids a scrollbar strip on the right |
| `--user-data-dir=<dir>` | Required; otherwise it fights the already-running browser profile |
| `--screenshot=<path>` | Output PNG path |

Unverified here: true full-page capture (give `--window-size` enough height instead) and
`--default-background-color`.

## 6. Pitfalls

1. Chrome and Edge write progress lines to stderr. In PowerShell this surfaces as a red
   `NativeCommandError`; it is not a failure — verify with the file's existence and size.
2. Ignore unrelated browser log lines.
3. Quote paths containing spaces or non-ASCII characters.
4. Reuse one `--user-data-dir`. If it is locked, use another directory or kill the stale
   headless process.

## 7. Pages behind login (unverified)

Admin pages need a session cookie, so a plain screenshot only captures the login screen. A
CDP approach (`--remote-debugging-port`, inject the cookie, `Page.captureScreenshot`) is
possible but has not been verified here. Playwright and Puppeteer are not installed.

## 8. Reproducing a reference UI for comparison

To compare against a reference project without running it end to end:

1. Read the reference source: components, styles, theme tokens, and copy.
2. Write a self-contained static HTML file (inline CSS and SVG, real dimensions and colors)
   and label it as a static reproduction.
3. Capture it with the method in section 4.
