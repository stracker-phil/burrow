# Mode: triage change requests

Turns the owner's list of change requests and bug reports (pasted, or a file in `docs/plan/input/`) into
work where each item belongs. One list may name one app, several or the whole family. The question for every
item is where it gets fixed: a fix in the wrong place is copied into each app, or lost at the next upgrade.

## 1. Split and restate

One item per request or symptom; one sentence each, with the app(s) it was seen in. Restate the owner's
examples in demo values before they reach any file (`demo-data.md`). Keep the owner's order.

## 2. Find where each item lives

Read the code before routing: open the component, stylesheet or command behind the symptom.

| Where | Signs | Goes to |
|---|---|---|
| **Burrow's shared code** | The symptom comes from a `@burrow/ui` export, a Burrow stylesheet or a crate (the app imports it; Burrow `docs/ui.md`, `docs/crates.md`); seen in several apps | Burrow fixes it and releases; the app takes the fix with its next upgrade. An app never patches or overrides shared code locally |
| **A family decision** | The owner wants the same in every app: a look, a behavior, a capability; or the item contradicts the catalog | The catalog (mode `record`), then each app through `align` or `upgrade` |
| **The app alone** | The app's own page, command, data or layout | A step in the app's plan |
| **The owner** | Two readings change what gets built, or the item asks for something the catalog rules out | A question with a recommendation; the other items go on |

Shared code shows up in more than one app: an item reported for two apps is checked against Burrow first.

## 3. Act where the session runs

**In Burrow:** fix the shared-code items (each its own step, `ship-step`), record the family decisions, and
write nothing into an app. For each app with items of its own, end the report with a block the owner pastes
into that app's session: "Run the blueprint's triage mode on:" and the app's items, restated.

**In an app:** the app's items become steps of its plan (`.claude/rules/plan.md`, joining the open step
list): bugs first, each starting with a test that fails, then small changes, then features; items that touch
the same files share a step. Shared-code items and catalog candidates go into `docs/plan/review.md` under
"For Burrow", one line each (symptom, component or decision, apps seen in), never into the app's code or the
catalog. Owner questions go into `review.md` too.

## 4. Report

A table, one row per item: the item, where it goes (Burrow, catalog, app plan step, owner), and the next
action. Then the owner's questions, then the paste blocks for other apps.
