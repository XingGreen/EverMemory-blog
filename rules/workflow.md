# Workflow Rules

Workflow layer of the agent instructions. Sits between the non-negotiable
boundaries (safety, license, destructive Git) and the default principles in
`AGENTS.md`. When two entries in this file collide, the arbitration order below
decides.

## Arbitration order (higher wins)

1. **Safety, license, destructive-Git boundaries** — non-negotiable.
2. **Terminology ambiguity** — stop and clarify; no code change (§8).
3. **Task scope** — the restated goal bounds every edit (§10).
4. **The rules below**, applied in listed order.
5. **Default engineering principles** in `AGENTS.md`.

---

## 1. Fix bugs as they surface

A defect found while working on a task is fixed in the same pass — not logged
for later, not left as a caveat in the report. Only stop first if the fix would
fall outside the scope table, and then say why.

## 2. A failed fix is reverted, never patched by hand

Default to revert. Fix forward only when **all** of the following hold:

- the incident is not S1 (data, security or a core flow),
- the cause is confirmed inside a 30-minute window,
- the fix is small and testable,
- rollback is harder than the fix.

When a change does not achieve its stated goal, revert it to the last
known-good state and report. Do not keep editing on top of a broken attempt: a
hand-written patch over a wrong change tends to introduce a second defect while
hiding the first.

Concretely: `git revert`, or `git checkout <good> -- <file>`, confirm the file
really is back to the good state, then restart from a fresh diagnosis. Never
"improve" the code you just failed to get right in the same attempt.

Full decision process: `rules/project-rules.md` §11.

**Boundary: "failed" ≠ "out of scope".** This rule covers a change that does not
achieve its stated goal. A change that works but sits outside the current task is
finished work: commit it on a `keep/<name>` branch, note it in `todo.md`, and
continue the in-scope task. Discarding it — `git checkout --`, `git restore`,
`git stash drop`, `git reset --hard`, a revert commit — destroys verified work
and is forbidden regardless of who wrote it.

## 3. Every change lands on its own branch

Create the feature branch before the first edit, however small the change, and
commit there. No direct commits to `master`, and no finished work left
uncommitted in the working tree.

## 4. Merge as soon as the work is done

When the branch is complete and verified, squash it into one commit, merge,
delete the local branch, switch back, and `git pull`. Never push; remote branch
deletion is also a push and is prohibited. A one-off exception requires explicit
owner authorization. Do not park a finished branch waiting for a go-ahead — with
one exception: work that turns out to be **outside the current task** (see §2) is
parked on `keep/<name>`, recorded in `todo.md`, and reported, because deleting it
would destroy verified work.

## 5. No approval ledger

Commit history is the record of shipped work. Do not maintain a separate
approval file; the owner reviews the commits directly. `todo.md` remains the
only local ledger, and it holds outstanding or failed work only.

## 6. Task ledger

Every task that was NOT executed — failed and deferred, proposed but not
confirmed, skipped, or forgotten — must be recorded in the project's `.todo`
file. No omissions: the ledger is the single source of truth for outstanding
work. `todo.md` and `.todo` are local-only and gitignored; create them if
absent.

`todo.md` holds **outstanding work only**. When an item is finished, tick it,
write the commit hash, then move the whole entry to `todo-done.md` (also
local-only) in the same pass. The archive keeps the original text, so a later
"did we already do this?" check is a grep across both files, not a memory
test — `todo.md` is gitignored, so a deleted entry cannot be recovered from
history.

When a request carries a long or complex task list, record the whole list in
`todo.md` before starting: the agent runtime's own task tool may not hold a
list that size, so it must never be the only place the work is tracked.

## 7. Long lists are modularised, easy to hard

When a request carries many items, split it into modules ordered by difficulty
— mechanical fixes first, analysis and evaluation next, refactors and
migrations last — and work them in that order. The order exists so that the
inexpensive wins land even if the session ends early.

## 8. Terminology ambiguity stops the work

When the user names something with a vague or contradictory term (for example
mixing up "loading progress bar" and "loading circle"), make no code change at
all. Stop, state what you believe they mean, and wait for an explicit answer
before acting.

## 9. Stay on the current task

Without an explicit new instruction, never drift away from the task in progress.
The conversation context and the current task goal decide what gets touched;
never switch the object of work on your own initiative (for example, do not
wander onto an unrelated branch while the task is about a specific screen).

## 10. Restate, then act; never claim unverified work

Before touching anything, restate the task goal in one sentence and keep every
edit inside it — a wider reading is not a licence to widen the change. When a
reference image, layout, or sample exists, it is the contract: match its
structure, and never substitute your own arrangement for it.

The restated goal goes on the first line of every report, as `Goal: ...` (§11).

## 11. UI acceptance — screenshot report template

A DOM probe, a computed-style read, or "`tsc` passes" is not evidence that the
interface changed — the owner cannot see any of it. Before reporting a UI
change as done, attach a screenshot of the rendered result in which the change
is **visible**, and point at what to look at: which panel, which group, which
row. A change that is only detectable by reading the DOM has not been
demonstrated. Headless capture: [`docs/screenshot-guide.md`](../docs/screenshot-guide.md).

Report every UI change with this template:

```
Goal: <one-sentence restated goal from §10>
Precondition: <screen and state, e.g. "编辑已有文章 → 文章信息 → 底部">
Look at: <panel / group / row where the change is visible>
Screenshot: <path>
Reference comparison: <match, or differences found and fixed>
```

- **Reachability.** When the change sits inside a collapsed group, a
  sub-panel, or below the fold, say so and give the path to reach it
  ("文章信息 → 高级选项 → 底部"), or open it for the screenshot. "Verified by
  probe" without an image is the same defect as claiming a fix that was never
  rendered.
- **Precondition.** A UI change often only exists in one state: edit mode but
  not create mode, an existing record but not a new one, an unlocked panel but
  not a locked one, a filled field but not an empty one. State the
  precondition in the same sentence as the change — "编辑已有文章 → 文章信息 →
  底部" — not just "在面板底部". A change whose reachable states are not listed
  is not reported yet. When the owner reports "看不到", the first question is
  **which screen and which state**, not a fresh investigation of rendering.
- **Reference comparison.** Screenshots are compared to the reference
  repeatedly, not once: after the first render, after every fix, and again
  before reporting. The comparison covers padding, gutters, and the boundaries
  between regions — not just whether the content appeared. Copy that renders is
  not a layout that works: a title stuck to the card edge, a button pushed out
  of its container, a control that shifted off its column, or two independent
  regions that visually merge into one (padding and gutter too close in size)
  are all failures, and are fixed before anything is claimed.

## 12. A rule that contradicts the code is fixed, not obeyed

This file, `rules/`, and `docs/` are allowed to be wrong. When a procedure
described in them no longer matches what the repository actually does — a file
that does not exist, a check that cannot run, a rule the code never followed, a
duplicated or contradictory clause — correct the rule in the same pass that
discovers it, cite the evidence (path, commit, measured value) in the commit
message, and say what changed in the report.

Do not silently work around a stale rule, and do not "obey" it into the code.
The correction does not license widening the task: fix the rule that blocked
the work, and leave the rest of the document alone.

## 13. A rule written is a rule used

Before starting a task, read `AGENTS.md` and every rule file for the area you
will touch (see the task → document map in `AGENTS.md`). A rule that exists is
executed, not merely cited: before reporting work, check the diff against every
rule that applies, and treat a violation as a defect. When a session produces a
durable rule, write it into the spec in the same pass — a rule that lives only
in the conversation does not exist.

---

## History

Standing instructions merged into this file when the workflow layer was split
out of `AGENTS.md` (2026-12-07):

- 2026-12-01 — every UI task is reported with a screenshot (now §11).
- 2026-12-02 — state the precondition before asking anyone to look (now §11).
- 2026-11-30 — workflow block supersedes every earlier rule (now the
  Arbitration order above).
