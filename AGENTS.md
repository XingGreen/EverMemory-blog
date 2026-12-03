# Agent Instructions for EverMemory's Blog

## Summary

An Astro 7 + Svelte 5 personal blog with a built-in admin dashboard. Posts are Markdown /
MDX files in `src/content/posts/`; frontend pages are prerendered at build time; admin pages
and API routes run on the server adapter. Swup handles in-site navigation and skips
`/admin/` and `/login/`. Development happens on Windows.

**Engineering** conventions (directory layout, naming, build wiring, test shape) follow the
reference project **Shirone** (MIT). When unsure how something should be *wired*, read its
`AGENTS.md`, `rules/`, and `docs/` first and match that standard. Reference projects are chosen
per task and never hardcoded into committed files; machine paths live under `.workbuddy/`
(gitignored).

**Admin design** takes **flare-stack-blog** as its design base: its layout ideas, interaction
patterns and information architecture are the starting point for anything under `/admin/`,
including the numbers — type sizes, spacing, control heights, panel geometry. Read the rendered
dashboard itself rather than this repository's copy of it. The AS-IS layout is not the contract.

That project is **GPL-3.0-only**; this one is MIT. Borrow the idea, write the implementation:
never copy its source, its stylesheets, or its class names into a committed file, and never
render its screenshots into the repository. License boundary in
[`rules/project-rules.md`](./rules/project-rules.md) §9.

**Visual** standards stay ours: [`docs/ADMIN_UI.md`](./docs/ADMIN_UI.md) defines the vocabulary
(tokens, type scale, colour jobs, primitives), and it is where every `/admin/` screen is checked
for coherence — five type sizes, one spacing scale, one accent colour. When this document and a
rendered flare-stack-blog screen disagree about a *number*, the reference wins and `ADMIN_UI.md`
is corrected in the same pass. When they disagree about *inventing a new pattern*, the design
system wins. What went wrong before was copying four different reference screens, each locally
sensible and collectively incoherent: four page headers, four page-title sizes. The fix is the
shared vocabulary, not per-page imitation.

## Must-follow rules

- **Workflow — supersedes every earlier rule.** If this block conflicts with anything else in
  this file, with `rules/`, with `docs/`, or with a habit carried over from an earlier session,
  this block wins. The older wording is void; do not try to reconcile the two.

  1. **Fix bugs as they surface.** A defect found while working on a task is fixed in the same
     pass — not logged for later, not left as a caveat in the report. Only stop first if the fix
     would fall outside the scope table, and then say why.
  2. **A failed fix is reverted, never patched by hand.** When a change does not achieve its
     stated goal, revert it to the last known-good state and report. Do not keep editing on top
     of a broken attempt: a hand-written patch over a wrong change tends to introduce a second
     defect while hiding the first. Concretely: `git revert`, or `git checkout <good> -- <file>`,
     confirm the file really is back to the good state, then restart from a fresh diagnosis.
     Never "improve" the code you just failed to get right in the same attempt.
  3. **Every change lands on its own branch.** Create the feature branch before the first edit,
     however small the change, and commit there. No direct commits to `master`, and no finished
     work left uncommitted in the working tree.
  4. **Merge as soon as the work is done.** When the branch is complete and verified, squash it
     into one commit, merge, delete the branch (local and remote), switch back, and `git pull`.
     Do not park a finished branch waiting for a go-ahead.
  5. **Approval ledger, kept separate from the task ledger.** A finished task is appended to
     `APPROVAL.md` by the agent, immediately, under the header of the round it belongs to — the
     owner ticks the box, the agent never does. It is a *separate* file from `todo.md` and the
     two never merge: `todo.md` holds what is outstanding or failed, `APPROVAL.md` holds what
     shipped and awaits human sign-off. Group entries by conversation round, append new rounds
     at the end, never rewrite earlier ones, and state the evidence (commit hash, measurement)
     instead of a subjective claim. Do not ask the owner to transcribe work the agent already
     knows; recording it is the agent's job.
  6. **Task ledger.** Every task that was NOT executed — failed and deferred, proposed but not
     confirmed, skipped, or forgotten — must be recorded in the project's `.todo` file. No
     omissions: the ledger is the single source of truth for outstanding work. When a request
     carries a long or complex task list, record the whole list in `todo.md` before starting:
     the agent runtime's own task tool may not hold a list that size, so it must never be the
     only place the work is tracked.
  7. **Ten-minute budget per item.** If a single item is not finished within ten minutes of
     work, stop it, record it in `todo.md` with the reason and what was learned, and move on to
     the next item. Do not spend a whole session on one defect; revisit it in a later pass with
     the notes already on file.
  8. **Long lists are modularised, easy to hard.** When a request carries many items, split it
     into modules ordered by difficulty — mechanical fixes first, analysis and evaluation next,
     refactors and migrations last — and work them in that order. The order exists so that the
     inexpensive wins land even if the session ends early.

  9. **Terminology ambiguity stops the work.** When the user names something with a vague or
     contradictory term (for example mixing up "loading progress bar" and "loading circle"),
     make no code change at all. Stop, state what you believe they mean, and wait for an
     explicit answer before acting.
  10. **Stay on the current task.** Without an explicit new instruction, never drift away from
     the task in progress. The conversation context and the current task goal decide what gets
     touched; never switch the object of work on your own initiative (for example, do not
     wander onto an unrelated branch while the task is about a specific screen).
  11. **Restate, then act; never claim unverified work.** Before touching anything, restate the
     task goal in one sentence and keep every edit inside it — a wider reading is not a licence
     to widen the change. When a reference image, layout, or sample exists, it is the contract:
     match its structure, and never substitute your own arrangement for it. Any UI change is
     finished only after a screenshot self-check at the real viewport — read the rendered result,
     name what is wrong, fix it, shoot again. "Done" without that check is not allowed, and
     neither is reporting a fix that was never rendered.
  12. **Every UI task is reported with a screenshot.** (Owner's instruction, 2026-12-01.)
     A DOM probe, a computed-style read, or "`tsc` passes" is not evidence that the interface
     changed — the owner cannot see any of it. Before reporting a UI change as done, attach a
     screenshot of the rendered result in which the change is **visible**, and point at what to
     look at: which panel, which group, which row. A change that is only detectable by reading
     the DOM has not been demonstrated.
     When the change sits inside a collapsed group, a sub-panel, or below the fold, say so and
     give the path to reach it ("文章信息 → 高级选项 → 底部"), or open it for the screenshot.
     "Verified by probe" without an image is the same defect as claiming a fix that was never
     rendered.

  13. **State the precondition before asking anyone to look.** (Owner's instruction, 2026-12-02.)
     A UI change often only exists in one state: edit mode but not create mode, an existing
     record but not a new one, an unlocked panel but not a locked one, a filled field but not an
     empty one. Say that precondition in the same sentence as the change — "编辑已有文章 →
     文章信息 → 底部" — not just "在面板底部".
     The owner tested a danger zone dozens of times on the new-post page, where it cannot exist,
     because the report said where it was and not when it was. When they report "看不到", the
     first question is **which screen and which state**, not a fresh investigation of rendering.
     A change whose reachable states are not listed is not reported yet.

  14. **Compare against the reference until the geometry matches.** Screenshots are compared to
     the reference repeatedly, not once: after the first render, after every fix, and again
     before reporting. The comparison covers padding, gutters, and the boundaries between
     regions — not just whether the content appeared. Copy that renders is not a layout that
     works: a title stuck to the card edge, a button pushed out of its container, a control that
     shifted off its column, or two independent regions that visually merge into one (padding
     and gutter too close in size) are all failures, and are fixed before anything is claimed.

  15. **A rule that contradicts the code is fixed, not obeyed.** The owner's standing
     instruction (2026-11-30): this file, `rules/`, and `docs/` are allowed to be wrong. When a
     procedure described here no longer matches what the repository actually does — a file that
     does not exist, a check that cannot run, a rule the code never followed, a duplicated or
     contradictory clause — correct the rule in the same pass that discovers it, cite the
     evidence (path, commit, measured value) in the commit message, and say what changed in the
     report. Do not silently work around a stale rule, and do not "obey" it into the code.
     The correction does not license widening the task: fix the rule that blocked the work, and
     leave the rest of the document alone.

- **Reuse a similar design; never build a second one.** (Owner's instruction, 2026-11-30.)
  Before styling anything, find the existing element in this project that already solves the same
  problem and **copy its values**: the selected state of the main sidebar, the button levels in
  `ui-base.css`, the list-row shape, the form field. Reuse means the same tokens, the same
  weights, the same radii, the same hover — not "a similar-looking one, built fresh".
  The owner's reason is time: a hand-built near-duplicate costs a review round to be told it does
  not match, which is slower than reusing the original. Two definitions of the same idea are a
  defect even when both look acceptable in isolation, because the next change lands in only one
  of them.
  Concretely: a view switch that highlights its active option is the same problem as the sidebar
  highlighting the current page — read `.nav-item.active` and reproduce it. If nothing in the
  repository fits, say so before writing a new one; do not silently invent a third style.

  **Similar means the same treatment for the same part, not replacing the whole thing.** Take
  the *selected-state* values from the sidebar; keep what the element owns itself — a segmented
  toggle still owns its track, a card still owns its border, a row still owns its divider.
  Copying the reference's highlight and then deleting the control's own background is a
  regression, not reuse: the borrowed part and the owned part serve different jobs.

- **UI standards.** Anything under `/admin/` follows [`docs/ADMIN_UI.md`](./docs/ADMIN_UI.md):
  five type sizes, one spacing scale, one accent colour that only means "needs you", and the
  three primitives in `src/components/admin/ui/`. Pages fill in those primitives; they do not
  restyle them, add a header of their own, or introduce a sixth font size. The public blog is
  out of scope and keeps its own theme.
- **Copy.** Anything a user can read — public pages and `/admin/` alike — carries only what the
  user came for: what this is, what to do, what happened. Design rationale, refactor notes,
  review findings, mechanism names (`JWT`, `12-column grid`, "this replaces the old table") and
  any other inside-baseball explanation belong in code comments or `docs/`, never on screen.
- **CSS.** `!important` is an ownership contract, not a shortcut. Before reaching for it,
  exhaust the cheaper fixes: delete the wrong upstream rule, repair the selector or scope,
  expose a prop or CSS custom property, or reorder within the same owner. It is allowed only
  when a real ownership boundary exists — overriding third-party or generated styles that
  cannot be fixed upstream (scoped to the integration root, minimal properties), an explicit
  caller-override API where Svelte's scoped hash stably beats utility classes, a
  user-preference or media boundary (`prefers-reduced-motion`, `@media print`), or a
  documented compatibility layer for an external contract. Never use it to repair a broken
  selector, win a specificity fight inside one owner's own template and styles, or stack
  `!important` against `!important` — refactor the boundary instead. Every use carries an
  adjacent English comment naming who owns the overridden declaration and who owns the final
  value. Existing occurrences are grandfathered: constrain new code, do not sweep the old
  ones. Full policy in `rules/project-rules.md` §6.
- **Zero-burden optionals.** Anything that can be switched off — Turnstile, login alerts,
  widgets, third-party integrations — must cost nothing when disabled: zero external requests,
  zero placeholder DOM or layout shift, zero bundle growth (load on demand instead), and no
  migration burden on existing content. Verify the disabled state when reviewing such a
  feature, not only the enabled one.
- **Accessibility.** Keyboard, focus, contrast, and motion rules live in
  [`rules/a11y.md`](./rules/a11y.md). Native semantics first, every control named, Esc closes
  overlays, `:focus-visible` everywhere, both themes pass. A type check is not a11y proof.

- **Scope.** The whole repository is editable, frontend and build wiring included.
  The rules that still bind are the quality ones above — no reinvention, no invented values, no
  placeholders, the design system for anything under `/admin/` — not a path allowlist. Keep a
  change inside what the task asked for regardless of what is editable.

- **Decide and execute.** Routine code edits, file organisation, and formatting: decide and run
  them without asking. When a standard, style, or architecture question is unclear, read the
  reference project (Shirone) or the existing implementation and follow that — do not ask. Never
  invent unknown values and never leave placeholders (`<xxx>`, `TBD`, "to be filled in"). Stop
  and report only when the instruction conflicts with the real system behaviour (would crash or
  corrupt data), or when the action touches sensitive data or destructive Git operations.

- **No reinvention.** An existing plugin/package — or the project's own current solution —
  always outranks hand-rolling a replacement. Hand-written substitutes are the last resort, not
  a default: before writing custom code, check `package.json` / `node_modules`, then official
  library docs, then a license-checked reference project. If nothing fits, stop and report what
  is missing and which options exist. Adding a dependency requires reporting the trade-off
  first. Reuse `src/i18n/` keys instead of writing copy; reuse `src/utils/markdown-renderer.ts`,
  `src/utils/mdx-runtime.ts`, and the existing preview APIs instead of building a second
  Markdown pipeline.

- **Attribution and business boundary.** Preserve the original author's name and license
  notices (Footer, SiteInfo, README) — this is not negotiable. This is a public,
  community-maintained project: OOBE and the entire admin dashboard are original work by the
  project's maintainers, with no upstream lineage. Self-built modules carry the maintainers'
  attribution, and never carry upstream names, links, or traces into them. **Design inspiration
  is not lineage**: the README line crediting flare-stack-blog (GPL-3.0-only) as the admin
  design's starting point stays, and it is not a contradiction of this clause — inspiration is
  idea-level, lineage is code-level. That credit appears in all five README language versions.
- **License.** Check the license of third-party code before reading or adapting it. This project
  is MIT; copyleft source must not be copied in — study the intent, write the implementation.
  Never remove `LICENSE`, the copyright lines in any `README*.md`, or the GPL inspiration
  notice. Never commit absolute paths, usernames, keys, or `.env*`. Credentials are given to a
  session through `.env.local` (gitignored) or the shell — never typed into a tracked file,
  a commit message, a report, or a command line that lands in history.

- **Git.** Never develop on `master`; create a feature branch. Commits inside the branch may be
  granular, but **squash or rebase before merging** until the branch is one coherent commit, and
  confirm the history is clean first. Merge squashed so `master` gets exactly one commit per
  iteration. Afterwards delete the branch, switch back, and `git pull`. Run this normal flow
  without asking. Stop and report before destructive Git operations: force push, `reset --hard`,
  rewriting published history, or deleting an unmerged branch. Rewriting published history
  needs a backup branch, explicit approval, and `--force-with-lease`. Commit messages: one short
  subject line,
  body at most two lines describing only what changed — no narrative, no conversation traces.

- **Verify.** `pnpm check`, `pnpm type-check`, and `pnpm test:run` for logic. For style changes
  also run `npx biome check <files>`, check brace balance inside `<style>`, and request the
  compiled module (expect HTTP 200) — `astro check` does not parse CSS. UI changes require
  screenshots for acceptance; a passing type check is not visual proof. Report evidence, never
  "should be fine".

- **Documentation.** Keep the AI-generated notice on the first line of every README language
  version. Do not repeat the repository URL in maintenance sections. Badges use shields static
  badges with official logos and brand colors; never show Issues/Stars counts. Keep all language
  versions structurally identical, translate only. Keep `todo.md` checked off with commit hashes.

- **Language.** Documentation, code comments, and commit messages are English. Chinese only
  appears in user-facing copy and `src/i18n/` strings. Migrate existing Chinese documents only
  when a task touches them; no mass rewrites.

## Required documents

- [`rules/project-rules.md`](./rules/project-rules.md) — scope table, Git policy, CSS rules, and
  delivery rules in full.
- [`docs/ADMIN_UI.md`](./docs/ADMIN_UI.md) — the dashboard's design system: tokens, type scale,
  colour jobs, the three primitives, and the forbidden list. Required before any `/admin/` UI
  change.
- [`rules/pitfalls.md`](./rules/pitfalls.md) — dev-server, build, and styling traps that have
  caused real breakage. Read before changing icons, styles, or the build pipeline.
- [`rules/a11y.md`](./rules/a11y.md) — keyboard, focus, contrast, and motion rules. Required
  before adding or changing any interactive component, dialog, or overlay.
- [`rules/component-api.md`](./rules/component-api.md) — props naming, slot, and conditional
  rendering conventions for Svelte components. Required before adding or changing a
  component's public interface.
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — routing, configuration, content
  collections, tests, build pipeline, and deployment.
- [`docs/PROVIDERS.md`](./docs/PROVIDERS.md) — auth and storage adapter interfaces, provider
  selection, and the permission model. Required before touching admin APIs.
- [`docs/ADMIN_MANUAL.md`](./docs/ADMIN_MANUAL.md) — dashboard usage and environment variables.
  Required before changing admin APIs or authentication.
- [`docs/EMERGENCY_OPS.md`](./docs/EMERGENCY_OPS.md) — recovery procedures.
- [`docs/screenshot-guide.md`](./docs/screenshot-guide.md) — headless capture for UI acceptance.
- [`src/config/README.md`](./src/config/README.md) — configuration reference. Required before
  changing config types or values.
- [`docs/CONFIG_EFFECT_MODE.md`](./docs/CONFIG_EFFECT_MODE.md) — which config keys are
  runtime and which need a rebuild, and what upgrading one actually costs. Required before
  changing a config item's `runtime` flag or adding runtime merging on the frontend.
- [`README.md`](./README.md) and the four language versions — positioning and usage.

## Validation

- `pnpm dev` serves `http://localhost:4321`; the dashboard is at `/admin/`.
- `pnpm check` (`astro check`) must report 0 errors before committing.
- `pnpm type-check` runs `tsc --noEmit --isolatedDeclarations`; the existing error count must not
  grow.
- `pnpm test:run` is the single-run suite. `pnpm lint` and `pnpm format` both write files, so use
  `npx biome check <files>` when a check must not modify anything.
- `pnpm build` runs the turbo pipeline: icons → LQIPs → config snapshot → taxonomy check →
  Astro build → font subsetting → Pagefind.
- If Stylus or Svelte output looks stale, clear `node_modules/.vite` and `.astro`, then restart.

## Repository context

- Admin writes differ by capability: post saves write local files only and return 403 in
  production; deletes and pushes go through the GitHub App (`sync/apply` commits many files in
  one GraphQL call, which triggers a single deployment); site configuration and taxonomy write
  straight to GitHub in production; secrets are local-only.
- `src/content/spec/` holds `about.md`, `friends.mdx`, and `guestbook.md`, read by `/about/`,
  `/friends/`, and `/guestbook/` through `getEntry("spec", …)`. It is not a generic "special
  pages" collection.
- Five UI languages: `en`, `ja`, `ru`, `zh_CN`, `zh_TW`. `zh_CN_zaku` is commented out.
- The adapter is chosen by environment variable: `CF_WORKERS` wins over `VERCEL`; neither falls
  back to `@astrojs/node` standalone. `BASE_PATH` controls `base`. New adapter-affecting
  variables must be registered in `turbo.json` under the `astro-build` task env.
- Admin overlays are portalled to `document.body`: `.admin-content` applies a `zoom`, so
  `position: fixed` offsets inside that subtree are scaled a second time.
