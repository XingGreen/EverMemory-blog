# Admin UI Standards

The dashboard's own design system.

## 0. Source of truth

The measurements below are fixed by this document. A screen is checked against them, not against
another project's rendering: when a page and this document disagree, the page is wrong.

## 1. Scope

Everything under `/admin/` — pages, panels, modals, editors. The public blog is out of scope and
keeps its own hue-driven theme.

## 2. Tokens

Defined in `src/styles/admin.css` and inherited by everything inside `.admin-shell`.

| Token | Value | Use |
| :--- | :--- | :--- |
| `--admin-gutter` | `1.5rem` | page horizontal padding; list rows bleed to it |
| `--admin-block-gap` | `1.25rem` | vertical gap between page blocks |
| `--admin-fs-page` | `1.75rem` | page title (default) |
| `--admin-fs-page-dense` | `1.3125rem` | page title on list pages only |
| `--admin-fs-item` | `1.0625rem` | row / card title |
| `--admin-fs-body` | `0.875rem` | buttons, inputs, dialogs |
| `--admin-fs-meta` | `0.75rem` | secondary copy, descriptions |
| `--admin-fs-data` | `0.6875rem` | machine data, always with `--font-mono` |

Spacing is a closed set: **4 / 8 / 12 / 16 / 24 / 32 px** (`0.25 / 0.5 / 0.75 / 1 / 1.5 / 2rem`).

## 3. Typography

Five sizes, no others.

| Role | Size / weight | Notes |
| :--- | :--- | :--- |
| Page title | 28 / 650 | 21 / 650 on list pages (`dense`) |
| Row title | 17 / 600 | one per row, truncates with ellipsis |
| Body | 14 / 400 | buttons, inputs, dialog copy |
| Meta | 12 / 400 | descriptions, field labels |
| Data | 11 / 400, mono | dates, counts, slugs, extensions, hashes |

Rules:

- **Chinese text never gets negative letter-spacing.** Latin titles may use `-0.01em`.
- **Mono is for machine output only.** Categories, descriptions and titles stay in the sans stack
  even though the CJK glyphs would fall back to sans anyway — the intent is what matters.
- Weight carries hierarchy before colour does. Do not use opacity to de-emphasise text; use the
  meta size or `--content-meta`.
- **Do not stack transparency on top of `--content-meta`.** It is already the weakest ink step
  (0.6 alpha in dark). `color-mix(content-meta 80%, transparent)` lands at 0.48 white, which at
  12px is unreadable on a dark card. Labels get `--deep-text` at 600; notes get `--content-meta`
  at 400. Two levers, not three.
- **A heading never shares a line with its own description.** Two sizes on one baseline read as one
  sentence that was cut in half (「管理员认证 决定谁能登录后台」). Title, then description on the
  next line.
- **A placeholder holds an example, never a status.** Placeholders vanish on focus and cannot be
  selected; anything a reader needs to know must live in text. `4423412` is a placeholder,
  「未配置」 is not.
- **The machine identifier is part of the row.** Where a field's value will be copied elsewhere
  (env var names, slugs, file paths), show it in mono beside the label and copy on click. Do not
  bury it in an overflow menu — it is the page's output, not a hidden convenience.
- **A form that talks to a third party owes the user a check.** "Filled in" is not "works":
  a wrong key pair, a revoked install and a renamed branch all look identical in a form. Where
  the page holds credentials for something external, give it one action that really asks, and
  report each stage separately so the failing link is visible.

## 4. Colour

Two jobs, nothing else:

1. **`--primary` means "needs you".** Pending deploy, unsynced, a failed save. If a piece of UI is
   coloured and nothing is waiting for the user, that colour is wrong.
2. **`--destructive` means "this removes something".** Delete buttons, error states, failed
   writes. It never decorates.

Everything else is ink: `--deep-text` for titles, `--content-meta` for secondary copy, and a
hairline (`--line-divider`) for structure.

Colour may also mark **state**, provided it lands on the word or the icon and never on a filled
shape: `--success` = nothing left to do, `--primary` = waiting on you, `--destructive` = failed.
A green check beside 已配置 reads as a fact.

One exception: **diff lines.** In a side-by-side or unified diff, green/red encode "this line was
added / removed" — that is content, not taxonomy, and it is the only colour convention users
already know by heart. Use `--success` and `--destructive`; never a raw colour literal.

Forbidden:

- Colour as taxonomy. Category, language and file type are data, not colour codes.
- Gradients on chrome. They belong to content (cover images), not to buttons or cards.

## 5. Primitives

`src/components/admin/ui/` holds the shared, restyle-free pieces.

### `PageHeader`

```
[ title (28 | 21) ]  [ rail: filters, inline ] ...... [ actions: search, buttons ]
──────────────────────────────────────────────────────────────────────────────
```

- Props: `title`, `meta?`, `dense?`, `bordered?`, `rail?` (snippet), `actions?` (snippet).
- One line. If it wraps, the page has too many controls in it — move a control into the rail or
  into a popover. The title neither shrinks nor wraps: the rail and the action group give way
  first, and the rail scrolls horizontally when it runs out of room.
- `dense` exists for list pages, where the list is the content and the title is furniture.
- Below 1023px the title and meta are hidden: the mobile top bar already shows the page name.
  Actions stay unless the page can prove the top bar duplicates them.
- The header owns the bottom hairline, and it owns exactly one per screen. When a tab bar sits
  directly underneath, pass `bordered={false}` and let the tab bar draw the line — otherwise two
  hairlines end up a few dozen pixels apart.

### `FloatField`

Floating-label input. Props: `label`, `value` (`$bindable`), `type?`, `hint?`, `disabled?`,
`placeholder?`. Owns its label↔input binding.

### `AdminPage` (one level up, in `src/components/admin/`)

The page shell: card, `PageHeader`, one scroll region, optional footer. The page supplies
content.

### List rows and filter rows

These are **not** extracted components. Each list page owns its row grid and filter row, because
the fields differ per page (`--post-rail-w` in `PostList`, the two-column workspace in
`TaxonomyManager`, the table in `LinksPage`). The shape:

```
title                                                      state
description                                  ·  category · .md      time
```

- A fixed right rail holds machine data only: state word on top, relative time below,
  right-aligned, mono.
- Hover swaps the rail for the row's actions. Keyboard does the same through `:focus-within`;
  touch shows both at once.
- Narrow screens: one column; title, description, meta line, then a row of state + actions.
- Filter rows sit directly under the header at `--admin-fs-meta` and keep their labels visible:
  two selects both reading "All" are indistinguishable without them.

## 5a. Long navigation

A page with more than about eight peer sections does not get a horizontal tab bar. Tabs that do
not fit get clipped, and a clipped tab strip with a hidden scrollbar means sections stop
existing for anyone without a trackpad.

Use a vertical rail instead:

- Fixed width (`13.5rem`), independent scroll, `border-right` against the content column.
- Group headings are 11px mono, sticky at the top of the rail, and not clickable.
- The active item gets a tinted background plus the accent colour; nothing else is tinted.
- The rail stacks vertically only when its content needs the height; it never pushes the content
  column wider than the remaining space.
- Below 1023px the rail collapses into a single `Select` at the top of the content column. One
  control, no horizontal scrolling, current item always visible.

The settings page is the reference implementation (`CONFIG_GROUPS` → `settingsGroups`).

## 6. Page skeleton

Every page is: `PageHeader` → optional `Toolbar` → one scroll region → optional footer.

`AdminPage` is the shell: card, one scroll region, optional footer, and it renders `PageHeader`
for its heading.

- Only the scroll region scrolls. Header, toolbar and footer are fixed.
- Every interactive element has a hover state the eye can catch. On dark surfaces a background
  step alone (`--btn-regular-bg` → `-hover`) moves one lightness stop and reads as nothing:
  pair it with a 1px inset ring or a border colour change. Inputs carry a resting border
  (`--input-border`), not a transparent one.
- Empty and error states live inside the scroll region and use `ui-btn` variants.

## 7. Actions

| Level | Style | Limit |
| :--- | :--- | :--- |
| Primary | `ui-btn ui-btn-primary` | at most one per page |
| Secondary | `ui-btn ui-btn-soft` | header actions |
| Tertiary | `ui-btn ui-btn-ghost` | reset, clear, cancel |
| Destructive | quiet text button, red on hover | editor header, confirm dialogs |

`ui-btn-sm` (36px) exists for a single action inside a dense row — a managed-key row, a table
cell. It is a size, not a level: pair it with one of the three variants above.

Destructive actions do not live in list rows. Deleting a post happens in the editor, where the
decision belongs; a row is for finding things.

Buttons are not links. A `<button>` never shows an underline — not in its resting state and not
on hover. Underlines are reserved for actual links (`<a href>`).

## 7b. Feedback: toast vs notice

Two shapes, chosen by whether the reader has to **think**, not by colour.

| | Light toast | Notice |
| :--- | :--- | :--- |
| Duration | ~2.4s, fixed | 5–10s, or until dismissed |
| Countdown bar | none | yes, pausable on hover |
| Close button | none | yes |
| Shape | pill, content width | panel, `min(25rem, 100vw - 2rem)` |
| Use for | "done" — save succeeded, link copied, file deleted | anything that must be read: a failure reason, sync progress, a delete with undo |

Rules:

- **No timeout and no close button on a short confirmation.** A pill that carries a
  progress bar and an × reads as something requiring a decision; 2.4 seconds later it is gone.
- **The reply to "did it work" is a toast; the reply to "why didn't it" is a notice.** A failure
  carries a reason the reader needs time to parse, so it is always a notice — even when it is
  one line.
- **Each lives in its own corner (owner, 2026-12-09).** The light toast sits at the **top
  centre**, 3rem down — the main column already starts 24px in, and the toast adds its own
  1.5rem inset, so it lands below the page header instead of on the card edge; the notice sits
  at the **bottom right**, 1.5rem in from both edges, stacking upward from the corner. They
  never share a slot, so a failure notice never lands on top of a "saved" confirmation. Both
  are portalled to `document.body` because `.admin-content` applies a zoom.
- **Both are inverted surfaces.** Background `--deep-text`, text `--card-bg` — two tokens that
  are already each other's opposite, so the pair flips with the theme. A white panel on a white
  card (light mode) or `0.25` on `0.23` (dark mode) reads as a bar the header pinned to itself
  rather than as feedback floating above the page. Severity stays on the icon badge and the
  countdown fill, never on the surface. This is the one place an accent-free block of ink is
  correct: both shapes are system feedback, not page content.
- **The countdown is a full-width strip on the panel's bottom edge.** It answers "how long do I
  have", so it spans edge to edge; an inset bar reads as decoration. Track colour is
  `currentColor` at 18%, so it stays visible on the inverted surface.

## 7a. Icon states (admin only)

Icon fill encodes selection state, and nothing else:

- A highlighted item uses the **solid** variant of its icon. Sidebar page options are the
  reference case: the active page renders the filled icon, the inactive pages render the
  outline variant.
- An icon that can never be highlighted always renders the **outline** variant.

This rule applies to the admin dashboard only; the public blog keeps its own conventions.

## 8. Forbidden list

Forbidden patterns:

1. A new header implementation, or a new page-title size.
2. Tinted status pills.
3. A second full-width hairline on one screen.
4. Magic padding values that only make sense for one component (`0.8125rem`, `1.4375rem`).
5. Opacity used to de-emphasise text.
6. Coloured icons that encode a category rather than an action.
7. Icons without text in a header action group (kill the icon-only toolbar).
8. **Explanatory copy about the work itself.** Any sentence that only makes sense to whoever built
   the page: design rationale, refactor notes, review findings, mechanism names, "this replaces…",
   "not three fields", "it gates the next step". A screen carries three things and nothing else —
   **what this is, what to do, what happened**. Everything else goes in a code comment, a commit
   message, or this document.

   Bad → good:
   - 「一个地址，不是三个字段」→「文章提交到哪里」
   - 「前两环通了才能取」→「App 安装到哪个账号」
   - 「用于签发 JWT 的私钥」→「只保存在本地，不会上传」
   - 「用它签出的 JWT 会被 GitHub 校验」→「上传后需要点一次『验证连接』」
