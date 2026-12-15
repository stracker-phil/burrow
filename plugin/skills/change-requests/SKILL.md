---
name: change-requests
description: Work through the owner's list of change requests and bug reports for the current app - take the list in, ask what is unclear once, turn it into plan steps, then build, check and commit them one by one. Use in an app of the family when the owner pastes or names a list of changes, bugs, feedback or wishes for this app (also a file in docs/plan/input/). Not for Burrow itself.
argument-hint: "[the list, or a file in docs/plan/input/]"
---

# Change requests

The owner hands this app a list of changes and bug reports. The list is already sorted: every item belongs
to this app. The session turns it into work that survives a session break, asks once, and then carries it
out under the app's own process (`CLAUDE.md`, `.claude/rules/`, `ship-step`).

## 1. Take the list in

- Save the list as the owner wrote it to `docs/plan/input/requests.md` (gitignored; append below an earlier
  list that is still open). Number the items `R1`, `R2`, … in the owner's order; the plan steps and the
  report use those numbers.
- One item per wish or symptom: split an item that asks for two things, keep the owner's words beside it.

## 2. Understand each item

For every item, before planning:

- **Find the code**: the page, component, command or store behind it. For a bug, find the cause, not only
  the symptom; reproduce it in the debug app (the `ship-step` launch and screenshot scripts) or in a test.
- **Check it against the family**: the design language (the `burrow:app-blueprint` skill, `references/ux.md`:
  stable controls, motion, text that never wraps), the app's ADRs and the catalog entry it touches. Build
  what the owner asked in the family's way (a new action is a command with a menu item, a palette entry and
  a shortcut; a setting lives in Settings).
- **Decide or ask**: where two readings would build different things, or the item asks for something an ADR
  or a Core decision rules out, it is a question. Everything else is decided by the session and listed in
  the report.
- **Shared code**: if the cause turns out to be in `@burrow/ui` or a Burrow crate after all, the app does
  not patch or override it. The item goes to `docs/plan/review.md` under "For Burrow" (symptom, component,
  how to reproduce) and the report says so.

Ask all questions at once, each with a recommendation, before building anything that depends on them
(AskUserQuestion, up to four per call). Items that do not depend on an answer go ahead.

## 3. Plan

Add the items to the app's plan (`.claude/rules/plan.md`), joining the open step list:

- Bugs first, then small changes, then features; items that touch the same files share a step, an item too
  big for one commit gets several.
- Each step file names its `R` numbers, the files it touches, the test that pins it (for a bug: the test
  that fails before the fix) and what to check in the running app.
- A step for an answer still pending waits at the end of the list.

## 4. Build

Step by step, each finished with `ship-step` (tests through the agents, the debug app launched and checked,
`scripts/dev/e2e.sh` for UI changes, a commit per step). A bug fix starts with the failing test. A change the
owner will see gets its line in `docs/plan/hand-checks.md` when only a hand can check it (both appearances,
hover, native menus).

## 5. Report

Once, at the end:

| R | Item | Outcome |
|---|---|---|
| R1 | <the item, short> | done (commit subject) · question · for Burrow · declined: <why> |

Then the questions still open, the decisions taken on the owner's behalf, what was checked by tests only,
and the hand checks left. When every item is done, `docs/plan/input/requests.md` goes.
