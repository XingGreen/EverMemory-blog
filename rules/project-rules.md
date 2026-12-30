# Project Rules

Full form of the rules summarized in [`AGENTS.md`](../AGENTS.md).

## Workflow

The workflow rules — fix on sight, revert a failed fix, one branch per change, merge when done,
and the two ledgers — live in [`rules/workflow.md`](./workflow.md). Read that file before
starting; it is the single source for those rules and their arbitration order.

## 1. Scope of change

| Area | Paths | Permission |
| :--- | :--- | :--- |
| Everything | the whole repository | edit directly |

The path allowlist is gone: the dashboard, the public theme, the build wiring and the tooling are
all editable. What still binds is the quality bar — the design system in `docs/ADMIN_UI.md` for
`/admin/`, the `!important` ownership policy in §6, the zero-burden rule for optional features, and
the attribution boundary. Editing a file is not permission to widen the task: keep each change
inside what was asked.

## 2. Requirement handling

- **Decide and execute.** Routine code edits, file organisation, and formatting are decided and
  run directly — do not ask for permission.
- When a standard, style, or architecture question is unclear, read `docs/ADMIN_UI.md` for
  anything visual under `/admin/`, and the existing implementation for everything else.
- Stop and report only when: the instruction conflicts with the real system behaviour (would
  crash or corrupt data), or the action touches sensitive data or destructive Git operations.
- Never invent values. Never ship placeholders: `<xxx>`, `TBD`, "to be filled in", "not
  specified", "to be added".
- Everything written into documentation must be verifiable in the repository or confirmed by the
  user. When a fact cannot be checked, ask.
- A plan means listing the work, not doing one item at a time. Related bugs found along the way
  are fixed in the same pass, and finished items are ticked off in `todo.md` (local-only).

- **Long task lists live in `todo.md`.** When a request arrives with many items (a multi-section
  sweep, a migration checklist), write the complete list into `todo.md` before the first edit and
  tick items off as they land. The runtime's internal task tool can cap or drop entries, so it is
  never the only record — the file is.

## 3. Git policy

Branching, squash-merge, branch deletion and the post-merge pull live in
[`rules/workflow.md`](./workflow.md) §3–4.

- Never push. Commits, merges and branch cleanup stay local; deleting a remote branch is a push
  and is prohibited.
- Stop and report before destructive Git operations: `reset --hard`, rewriting local history, or
  deleting an unmerged branch. A one-off push exception requires explicit owner authorization, a
  backup branch, and `git push --force-with-lease`.
- Commit messages: one short subject line; body at most two lines, only what changed. No
  reasoning, no narrative, no conversation traces.
- Stage only the files this change touches; avoid `git add -A` when unrelated edits exist.

## 4. Delivery

- Run `pnpm check` (and `pnpm test:run` for logic changes) before committing.
- For style changes, also run `npx biome check <files>` and verify brace balance; `astro check`
  does not parse CSS.
- **Name the state a change lives in.** Many UI changes exist only in one state — edit but not
  create, existing record but not new, unlocked but not locked. Give the precondition together
  with the location ("编辑已有文章 → 文章信息 → 底部"), or the owner will test where it cannot
  appear and every attempt fails for a reason nobody stated. When "看不到" comes back, ask which
  screen and state first.
- For UI changes, **attach the screenshot yourself** before declaring completion — the owner
  should not have to run the app to find out what changed. A type check is not visual proof, and
  neither is a DOM probe: if the change is only detectable by reading the DOM, it has not been
  demonstrated. Name the path to reach it when it sits in a collapsed group or below the fold.
- Report concrete evidence: command output, file paths, hashes, diff size. Never "should be
  fine".

## 5. Documentation

- Keep the AI-generated notice on the first line of every README language version, translated
  per language.
- Do not repeat the repository URL in maintenance sections.
- Badges: shields static badge, official logo, brand color. Never display Issues or Stars.
- All language versions share the same structure: same heading count, same table rows, same
  bullet count, same link targets. Translate text only.
- Documentation, prompts, code comments, and commit messages committed to this repository are
  English, so any contributor — including non-Chinese speakers using AI — can read them. Code
  identifiers, commands, file paths, and third-party proper nouns keep their original form.
  AI replies follow the user's language. User-facing copy remains in `src/i18n/`. Local-only
  notes (`todo.md`, memory files) may stay in Chinese.
- Write only certain, universal content into repository docs: no unverified facts, internal
  team assumptions, or placeholders.

## 6. CSS ownership boundaries (`!important`)

`!important` expresses a style-ownership contract: the overridden declaration comes from an
owner this codebase cannot (or should not) edit, and this owner must win. It is not a
shortcut for specificity problems between rules the same owner controls.

**Before adding one**, in this order: delete the duplicated or wrong upstream rule; repair
the selector (Svelte/Astro scope, `:global()`, class placement); expose a component prop,
variant, or CSS custom property as the override point; reorder within the same owner; raise
specificity with one stable component root class. Only if none of these apply and the case
matches an allowed scenario below, use `!important`.

**Allowed scenarios**

1. **Third-party or generated styles** that cannot be fixed upstream (Expressive Code,
   remark/rehype output, embedded widgets). Scope to the integration's root node, override
   only the necessary properties, and verify computed styles in the browser.
2. **Explicit caller-override API.** The component's API documents that callers may override
   this property, and the Svelte scoped hash stably beats the override class. The important
   lives at the call site, never inside the component's defaults. If the same override
   appears twice, add a real prop/variant instead.
3. **User-preference and media boundaries** (`prefers-reduced-motion`, `@media print`)
   disabling third-party animation or inline styles. Do not smuggle unrelated color or
   layout changes into the same block.
4. **Documented compatibility layer** for an external contract that cannot be upgraded in
   step. Requires a boundary comment, a regression check, and removal conditions.

**Forbidden**: repairing a misspelled or mis-scoped selector; resolving priority inside one
owner's own template and styles; overriding design tokens or hardcoding values; papering
over import order or duplicate styles; broad selectors without a component root; hover /
focus / active states; several unrelated properties in one block; `!important` vs
`!important` escalation (refactor the boundary instead).

**Comment**: every new `!important` carries an adjacent English comment naming who produced
the overridden declaration, who owns the final value, and why normal cascade cannot express
it: `/* !important boundary: <external owner>; this owner owns <invariant>. */` One comment
may cover a tight group of same-origin declarations, not a whole file.

**Verification**: confirm in the browser which stylesheet actually wins; check both themes,
narrow viewports, and reduced-motion where relevant; `astro check` does not parse CSS — run
`npx biome check <files>`. When reviewing a diff, treat each new `!important` as needing an
allowed scenario plus a boundary comment; reject the rest.

**Existing occurrences are grandfathered.** Constrain new code only; do not sweep
them. When touching a grandfathered declaration for other reasons, add the boundary comment
if the ownership is clear, and leave it alone otherwise.

## 7. Optional features (zero burden when disabled)

Anything that can be switched off — Turnstile, login alerts, widgets, third-party
integrations — must follow these four properties in its disabled state:

1. **Zero external requests.** No script, link, font, iframe, or analytics call is fetched.
2. **Zero DOM footprint.** No placeholder markup, empty card, or extra margin/padding; the
   page's DOM structure and layout do not shift.
3. **Zero bundle growth.** The third-party SDK is loaded on demand at runtime, never bundled
   into the main build just because the feature might be enabled.
4. **No migration burden.** Existing content frontmatter and config keep working without bulk
   edits; safe defaults inherit global settings.

Verify the disabled state when reviewing such a feature — enabled-state screenshots say
nothing about points 1–3. Applies to the public theme and `/admin/` alike.

## 8. Accessibility

Keyboard, focus, contrast, and motion rules are in [`rules/a11y.md`](./a11y.md). Short form:
native semantics first, every control has an accessible name, Esc closes overlays, focus
moves in and returns out of dialogs, `:focus-visible` on all interactive styles, both themes
pass contrast, `prefers-reduced-motion` is honored. Screenshots are not acceptance for
interactive changes — walk the flow with the keyboard.

## 9. Reusing a similar design

The owner's standing instruction (2026-11-30): **when a design already exists in this project,
copy it — do not build a fresh one that merely resembles it.**

The cause is concrete. A view switch that highlights its active option is the same problem as
the sidebar highlighting the current page. Building a second highlight from scratch produced a
flat accent fill where the sidebar used an accent tint plus 600 weight; both are defensible in
isolation, but only one is this project's answer, and the mismatch costs a review round that
reuse would have avoided.

So: before styling anything under `/admin/`, locate the existing element that already solves
that problem and reproduce its values — the same tokens, weights, radii, hover and transition.
`docs/ADMIN_UI.md` says where the vocabulary is defined; this rule says to use it rather than
to re-derive it.

- **Same idea, one definition.** Two implementations of one interaction are a defect even when
  each looks acceptable alone, because a later change lands in only one of them.
- **Read the source, not the screenshot.** Take the values from the component that owns the
  behaviour, so the reuse survives a token change.
- **If nothing fits, say so first.** Inventing a third style is the last resort; report what is
  missing before adding one.
- **Do not widen it.** Reuse covers the visual and interaction definition. It is not a licence to
  refactor the component you are borrowing from.
- **Reuse the matching part, keep the rest.** Copy the treatment that answers the same question —
  a selected state, a hover, a row's rhythm — and leave the element's own structure intact. A
  segmented toggle owns its track; a card owns its border. Deleting the control's own background
  because the reference element has none is not reuse: the reference solved a different problem,
  and the track is what tells the user the options belong together.

## 10. License and attribution

**The license boundary is absolute.** This project is MIT. Some third-party projects are
GPL-3.0-only; never copy their source files, stylesheets, class names, component names, or CSS
values verbatim into a tracked file. Never commit their screenshots, DOM dumps, or copied
markup. Reading their source to understand an interaction is allowed; transcribing it is not.
When an interaction can only be reproduced by copying, stop and report which one and why.

**Inspiration is not lineage.** `docs/ADMIN_UI.md` is this project's own vocabulary and the
place coherence is checked. Attribution required by a third-party license stays in the README
and in `LICENSE`; no upstream name, link or trace goes into a self-built module.

**No machine paths in tracked files.** Never commit absolute paths, usernames, or paths that
only exist on your machine. Tracked text refers to external references by a neutral name.

## 11. Failure handling

Default: **revert**. A fix is the exception, and only under the conditions below.

### Severity

- **S1** — data corruption, security, credentials, auth, payments, or a core flow unavailable.
  Revert or disable the feature immediately; do not spend time evaluating its value.
- **S2** — a major feature broken with a workaround, or a visible regression on a common path.
- **S3** — a minor or cosmetic regression.

### Decision process

1. **Freeze.** Stop merging and deploying. Keep logs, the failing version, and the error text.
2. **Classify.** S1 skips diagnosis; go to step 5.
3. **Attribute, time-boxed to 30 minutes.** Use `git diff` / `git log` / `git bisect` and the
   error stack to decide whether this change caused the bug. If the bug predates the change,
   treat it as a separate issue and do not block the release.
4. **Decide.**
   - Cause not confirmed within 30 minutes → revert.
   - Confirmed, but the fix touches auth, payments, data writes, needs a dependency or a
     migration, or is larger than about a third of the original change → revert.
   - Confirmed, small, testable, and rollback is harder than the fix → fix forward.
   - Irreversible change (data migration, published API contract) → forward-fix with a
     compensating plan; never blind-revert.
5. **Execute.**
   - Revert with `git revert` or by restoring the known-good version; never hand-write a reverse
     patch. Confirm the files are really back to the good state.
   - Roll back everything the change touched: code, configuration, migrations, caches, CDN,
     feature flags, scheduled jobs.
   - Fix forward on a separate branch: write a failing test first, fix, run the full validation,
     then merge.
6. **Record.** State which option was chosen and why. Add the missing test or monitor that
   would have caught it. Append the outcome to the task ledger.

### Anti-patterns

- Keeping a broken feature because of sunk cost.
- Stacking patches during an incident.
- Reverting without checking causality, and undoing unrelated work.
- Reverting code but leaving data, config, or caches behind.
- Closing the incident without a regression test.
