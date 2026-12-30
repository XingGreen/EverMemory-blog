# Agent Instructions for EverMemory's Blog

## Summary

An Astro 7 + Svelte 5 personal blog with a built-in admin dashboard. Posts are
Markdown / MDX files in `src/content/posts/`; frontend pages are prerendered at
build time. The admin (`/admin`, `/login`, `/setup`, `/api/admin`) is a separate
Astro application under `admin/` with its own build and deployment. Swup handles
in-site navigation and skips `/admin/` and `/login/`. Development must stay
cross-platform: scripts and commands work on Windows, macOS and Linux.

**Engineering** conventions follow the patterns already used in this
repository. When unsure how something should be *wired*, read the existing
implementation and match it.

**Visual** standards are this project's own:
[`docs/ADMIN_UI.md`](./docs/ADMIN_UI.md) defines the vocabulary (tokens, type
scale, colour jobs, primitives), and every `/admin/` screen is checked against
it. The shared vocabulary wins over per-page imitation.

**License.** This project is MIT. If a third-party project informed an idea,
write the implementation yourself: never copy its source, stylesheets or class
names into a committed file, and never render its screenshots into the
repository. Attribution required by a third-party license stays in the README.
License boundary in [`rules/project-rules.md`](./rules/project-rules.md) §10.

## Operating principles

Defaults behind the execution order and the workflow rules. When a rule prescribes a method but a
demonstrably better method exists for this case, use the better one and explain
the trade-off in the report. The license, security and destructive-Git
boundaries are not negotiable.

1. **Look it up; never guess an API.** Read the package, the types, or the
   existing caller first.
2. **Do not execute ambiguity.** If two readings produce different behaviour,
   state your reading and wait; the technical method is yours to choose.
3. **Never invent product behaviour.** Business logic and user-visible
   semantics come from the owner.
4. **Reuse before you create.** Prefer an existing component, utility, or
   interface over a new one.
5. **Verify by running it.** A passing type check is not proof; test the real
   path.
6. **Respect the architecture; deviate for a reason.** Follow existing
   patterns unless the alternative is demonstrably better.
7. **Admit what you do not know.** "I don't know" is progress; a confident
   guess is a defect.
8. **Refactor carefully.** Revert a failed change instead of patching over it.
9. **Never discard finished work.** A change that turns out to be outside the
   current scope is finished work, not a failure. Park it on a dedicated
   `keep/<name>` branch, record it in `todo.md`, and resume the in-scope task.
   Restoring a scope boundary is done by branching, never by discarding:
   `git checkout -- <path>`, `git restore`, `git stash drop`, `git reset --hard`
   and revert commits must not be used to "clean up" work that already ran and
   verified — including your own. Only a change that genuinely does not work is
   reverted (rule 8), and that is reported before it happens.
10. **Review prompts before landing them.** Evaluate whether a change to prompts,
    instructions or specs is correct and propose alternatives first; only
    proceed after the review passes. When the owner insists, execute it and
    record the override.

## Execution order

When rules collide, the higher entry wins:

1. **Safety, license, destructive-Git and no-push boundaries** — non-negotiable.
2. **Terminology ambiguity** — stop and clarify; make no code change
   ([`rules/workflow.md`](./rules/workflow.md) §8).
3. **Task scope** — the restated goal bounds every edit
   ([`rules/workflow.md`](./rules/workflow.md) §10).
4. **Workflow rules** — [`rules/workflow.md`](./rules/workflow.md): fix bugs as
   they surface, revert failed fixes, one branch per change, merge immediately,
   the todo ledger, modularise long lists, stay on task, screenshot
   report template, fix stale rules, use written rules. Read the file before
   acting; it holds the 13 numbered rules.
5. **Default principles** — this file.

## Standing rules

### Reuse a similar design; never build a second one

Before styling anything, find the existing element in this project that already
solves the same problem and **copy its values**: the selected state of the main
sidebar, the button levels in `ui-base.css`, the list-row shape, the form
field. Reuse means the same tokens, the same weights, the same radii, the same
hover — not "a similar-looking one, built fresh". If nothing in the repository
fits, say so before writing a new one; do not silently invent a third style.

**Similar means the same treatment for the same part, not replacing the whole
thing.** Take the *selected-state* values from the sidebar; keep what the
element owns itself — a segmented toggle still owns its track, a card still
owns its border, a row still owns its divider. Copying the reference's
highlight and then deleting the control's own background is a regression, not
reuse: the borrowed part and the owned part serve different jobs.

### UI standards

Anything under `/admin/` follows [`docs/ADMIN_UI.md`](./docs/ADMIN_UI.md):
five type sizes, one spacing scale, one accent colour that only means "needs
you", and the three primitives in `src/components/admin/ui/`. Pages fill in
those primitives; they do not restyle them, add a header of their own, or
introduce a sixth font size. The public blog is out of scope and keeps its own
theme.

**Every piece of text must have an explicit style, a measured contrast ratio and
spacing from the scale** — "looks fine in my screenshot" is not evidence:

- *Style exists.* A class with no matching rule is not styled. Deleting a block
  of CSS often orphans the rules around it; check that every class in the markup
  resolves to a declaration (`getComputedStyle`), not to the browser default.
- *Contrast ≥ 4.5:1* for normal text, ≥ 3:1 for 18px+ or bold 14px+, and for
  non-text UI (borders, icons). Measure with the real rendered colours, not the
  token names: `oklch()` and `rgba()` need compositing against the actual
  background before the ratio means anything.
- *Spacing comes from the scale.* No ad-hoc `margin: 13px`; gaps between
  sections, between label and value, and around buttons come from the documented
  scale so the whole admin keeps one rhythm.
- **Research before designing a control.** For any new or reworked control, look up how 2–3
  mainstream products solve the same problem (official docs, not memory) and put the options
  on the table before writing code: the mainstream shape, a variant, and — only if justified —
  a local invention. "I think this is nicer" is not a reason to deviate. If no mainstream
  product does it that way, say so first; the owner decides whether to invent.
  Two failures of this rule already happened: a self-invented collapse (stub + double-click +
  drag-to-collapse, none of which VS Code, Obsidian or WordPress do) and a self-invented
  two-pane date card for two editable dates (no mainstream CMS even exposes the second date).
- *No foreign CSS variables.* A component's locally-defined custom properties
  (`--md-ink-*` inside `PostList`) do not exist elsewhere — and never inside a
  portalled overlay. Use the global tokens from `admin.css` / `variables.styl`.

### Copy

Anything a user can read — public pages and `/admin/` alike — carries only what
the user came for: what this is, what to do, what happened. Design rationale,
refactor notes, review findings, mechanism names (`JWT`, `12-column grid`,
"this replaces the old table") and any other inside-baseball explanation belong
in code comments or `docs/`, never on screen.

### CSS

`!important` is an ownership contract, not a shortcut. Before reaching for it,
exhaust the cheaper fixes: delete the wrong upstream rule, repair the selector
or scope, expose a prop or CSS custom property, or reorder within the same
owner. It is allowed only when a real ownership boundary exists — overriding
third-party or generated styles that cannot be fixed upstream (scoped to the
integration root, minimal properties), an explicit caller-override API where
Svelte's scoped hash stably beats utility classes, a user-preference or media
boundary (`prefers-reduced-motion`, `@media print`), or a documented
compatibility layer for an external contract. Never use it to repair a broken
selector, win a specificity fight inside one owner's own template and styles,
or stack `!important` against `!important` — refactor the boundary instead.
Every use carries an adjacent English comment naming who owns the overridden
declaration and who owns the final value. Existing occurrences are
grandfathered: constrain new code, do not sweep the old ones. Full policy in
[`rules/project-rules.md`](./rules/project-rules.md) §6.

### Zero-burden optionals

Anything that can be switched off — Turnstile, login alerts, widgets,
third-party integrations — must cost nothing when disabled: zero external
requests, zero placeholder DOM or layout shift, zero bundle growth (load on
demand instead), and no migration burden on existing content. Verify the
disabled state when reviewing such a feature, not only the enabled one.

### Accessibility

Keyboard, focus, contrast, and motion rules live in
[`rules/a11y.md`](./rules/a11y.md). Native semantics first, every control
named, Esc closes overlays, `:focus-visible` everywhere, both themes pass. A
type check is not a11y proof.

### Scope

A change stays inside what the task asked for. The quality rules above bind
everywhere in the repository; an editable file is not an editable task.

### Decide and execute

Routine code edits, file organisation, and formatting: decide and run them
without asking. When a standard, style, or architecture question is unclear,
read the existing implementation and follow it — do not ask. Never invent
unknown values and never leave placeholders (`<xxx>`, `TBD`, "to be filled
in"). Stop and report only when the instruction conflicts with the real system
behaviour (would crash or corrupt data), or when the action touches sensitive
data or destructive Git operations.

### No reinvention

An existing plugin/package — or the project's own current solution — always
outranks hand-rolling a replacement. Hand-written substitutes are the last
resort, not a default: before writing custom code, check `package.json` /
`node_modules`, then official library docs, then a license-checked reference
project. If nothing fits, stop and report what is missing and which options
exist. Adding a dependency requires reporting the trade-off first. Reuse
`src/i18n/` keys instead of writing copy; reuse
`src/utils/markdown-renderer.ts`, `src/utils/mdx-runtime.ts`, and the existing
preview APIs instead of building a second Markdown pipeline.

### Attribution and business boundary

Preserve the original author's name and license notices (Footer, SiteInfo,
README) — this is not negotiable. This is a public, community-maintained
project: OOBE and the entire admin dashboard are original work by the project's
maintainers, with no upstream lineage. Self-built modules carry the
maintainers' attribution, and never carry upstream names, links, or traces into
them. **Design inspiration is not lineage**: the README line crediting the
GPL-licensed design inspiration as the admin design's starting point stays,
and it is not a contradiction of this clause — inspiration is idea-level,
lineage is code-level. That credit appears in all five README language
versions.

### License

Check the license of third-party code before reading or adapting it. This
project is MIT; copyleft source must not be copied in — study the intent, write
the implementation. Never remove `LICENSE`, the copyright lines in any
`README*.md`, or the GPL inspiration notice. Never commit absolute paths,
usernames, keys, or `.env*`. Credentials are given to a session through
`.env.local` (gitignored) or the shell — never typed into a tracked file, a
commit message, a report, or a command line that lands in history.

### Git

**Never push.** Commits and merges stay local: do not `git push`, delete remote branches, or
force-push. If a task seems to require a push, stop and report. This overrides every other Git
instruction.

Never develop on `master`; create a feature branch. Commits inside the branch
may be granular, but **squash or rebase before merging** until the branch is
one coherent commit, and confirm the history is clean first. Merge squashed so
`master` gets exactly one commit per iteration. Afterwards delete the branch,
switch back, and `git pull`. Run this normal flow without asking (workflow
rules: [`rules/workflow.md`](./rules/workflow.md) §3–4). Stop and report before
destructive Git operations: `reset --hard`, rewriting local history, or deleting
an unmerged branch. **Never discard work.** Out-of-scope or deferred changes are
committed on a `keep/<name>` branch and left there until the owner schedules
them; discarding uncommitted diffs (`git checkout --`, `git restore`) to "restore
scope" is forbidden — park the work instead, note it in `todo.md`, and say so in
the report. A one-off push exception requires explicit owner
authorization, a backup branch, and `--force-with-lease`. Commit messages:
one short subject line, body at most two lines describing only what changed —
no narrative, no conversation traces.

### Verify

`pnpm check`, `pnpm type-check`, and `pnpm test:run` for logic. For style
changes also run `npx biome check <files>`, check brace balance inside
`<style>`, and request the compiled module (expect HTTP 200) — `astro check`
does not parse CSS. UI changes follow the screenshot report template in
[`rules/workflow.md`](./rules/workflow.md) §11. Report evidence, never "should
be fine".

**Never stop the dev server to run a check.** `astro check` spawns a second
Vite that tries to clear `node_modules/.vite/deps`, which both fails under the
sandbox shim and would invalidate the cache of the server that is already
running. Keep the server up and verify with `biome check`, the dev server's own
compile errors, and page loads. Run `astro check` only when the owner
explicitly allows a restart, or at the end of a batch after asking.

### Documentation

Keep the AI-generated notice on the first line of every README language
version. Do not repeat the repository URL in maintenance sections. Badges use
shields static badges with official logos and brand colors; never show
Issues/Stars counts. Keep all language versions structurally identical,
translate only. Keep `todo.md` (local-only) for outstanding work: tick an item
with its commit hash, then move the entry to `todo-done.md` (local archive) —
`todo.md` never accumulates shipped work.

Write only certain, universal content into repository docs: no unverified facts,
internal team assumptions, or placeholders.

### Language

Documentation, prompts, code comments, and commit messages committed to this
repository are English, so any contributor — including non-Chinese speakers
using AI — can read and work with them. Code identifiers, commands, file paths,
and third-party proper nouns keep their original form. AI replies follow the
user's language. User-facing copy goes through `src/i18n/` strings. Local-only
notes (`todo.md`, memory files) may stay in Chinese. Migrate existing
non-English documents only when a task touches them; no mass rewrites.

## Task → required reading

| You touch... | Read first |
|---|---|
| Workflow, Git, ledgers, license | [`rules/workflow.md`](./rules/workflow.md) + [`rules/project-rules.md`](./rules/project-rules.md) |
| `/admin/` UI | [`docs/ADMIN_UI.md`](./docs/ADMIN_UI.md) + [`rules/a11y.md`](./rules/a11y.md) + [`rules/component-api.md`](./rules/component-api.md) |
| Admin APIs / auth / permissions | [`docs/PROVIDERS.md`](./docs/PROVIDERS.md) + [`docs/ADMIN_MANUAL.md`](./docs/ADMIN_MANUAL.md) |
| Icons, styles, or the build pipeline | [`rules/pitfalls.md`](./rules/pitfalls.md) |
| Config types, values, or `runtime` flags | [`src/config/README.md`](./src/config/README.md) + [`docs/CONFIG_EFFECT_MODE.md`](./docs/CONFIG_EFFECT_MODE.md) |
| Routing, content collections, tests, deployment | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) |
| UI screenshot capture for acceptance | [`docs/screenshot-guide.md`](./docs/screenshot-guide.md) |
| Recovery / incident response | [`docs/EMERGENCY_OPS.md`](./docs/EMERGENCY_OPS.md) |
| README or docs copy | `README.md` and the four language versions |

## Validation

- `pnpm dev` serves the site at `http://localhost:4321` and the standalone admin at
  `http://localhost:4322`; `/admin/` on 4321 redirects there.
- Pre-commit minimum: `pnpm check` + `npx biome check <files>` on touched
  files. Add `pnpm test:run` for logic changes, `pnpm type-check` when types
  changed. Full `pnpm build` (icons → LQIPs → config snapshot → taxonomy →
  Astro → fonts → Pagefind) only when the build chain, icons, or content
  schema changed.
- `pnpm lint` and `pnpm format` both write files, so use
  `npx biome check <files>` when a check must not modify anything.
- If Stylus or Svelte output looks stale, clear `node_modules/.vite` and
  `.astro`, then restart.

## Repository context

- Admin writes differ by capability: post saves write local files only and
  return 403 in production; deletes and pushes go through the GitHub App
  (`sync/apply` commits many files in one GraphQL call, which triggers a
  single deployment); site configuration and taxonomy write straight to GitHub
  in production; secrets are local-only.
- `src/content/spec/` holds `about.md`, `friends.mdx`, and `guestbook.md`,
  read by `/about/`, `/friends/`, and `/guestbook/` through
  `getEntry("spec", …)`. It is not a generic "special pages" collection.
- Five UI languages: `en`, `ja`, `ru`, `zh_CN`, `zh_TW`. `zh_CN_zaku` is
  commented out.
- The adapter is chosen by environment variable: `CF_WORKERS` wins over
  `VERCEL`; neither falls back to `@astrojs/node` standalone. `BASE_PATH`
  controls `base`. New adapter-affecting variables must be registered in
  `turbo.json` under the `astro-build` task env.
- Admin overlays are portalled to `document.body`: `.admin-content` applies a
  `zoom`, so `position: fixed` offsets inside that subtree are scaled a second
  time.
