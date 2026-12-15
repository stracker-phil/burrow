---
name: app-blueprint
description: The owner's blueprint for macOS desktop apps (Tauri 2 + Rust + React 19 + TypeScript, bun) shared by Taskboard, Daybook, TimeTracker, DataBee, Launcher, Hamster and Claude Manager - the single catalog of their architecture, UX, security, release and process decisions plus templates for every process file, script and config. Use it to set up a new app of this family, to align or modernize an existing app to the family decisions (writes a modernization plan), to upgrade an app to a newer Burrow release, to answer "how do our apps handle X" or "what did we decide about Y", to compare an app with its siblings, to triage a list of change requests or bug reports (sorting each into Burrow's shared code, the catalog or the app's own plan), and to propose recording a new decision in the catalog (only with the owner's explicit approval). Use it whenever the owner starts a new desktop app, mentions the blueprint or catalog, asks to bring an app up to date with the others, asks how a sibling app does something, or hands over a list of change requests or bug reports.
argument-hint: "new | align [app] | upgrade [tag] | review [app] | triage [list] | record [decision] | <question>"
---

# App blueprint

The owner builds a family of personal macOS apps on one stack, one architecture, one look and one process.
This skill holds the family's shared decisions in one place and applies them, so a new app starts from the
latest state and older apps can be brought up to date.

## Files

| File | Holds | Read when |
|---|---|---|
| `references/decisions.md` | The catalog: every family decision (slug, decision, why, rejected, options, reference code) | `new` and `align`: all of it. Otherwise its Contents, then the entries the task touches |
| `references/apps.md` | The apps, their paths, what each is the reference for, identity conventions | Before reading any app's code |
| `references/ux.md` | The family design language | Any UI work, new app, or align |
| `references/hardening.md` | The rules the code reviews produced: failure, check, code to copy, shared helpers; the review procedure | Any backend or page code, align, mode `review` |
| `references/new-app.md` | Procedure: set up a new app | Mode `new` |
| `references/align.md` | Procedure: audit an app and write a modernization plan | Mode `align` |
| `references/upgrade.md` | Procedure: move an app to a newer Burrow tag | Mode `upgrade` |
| `references/triage.md` | Procedure: route the owner's change requests and bug reports | Mode `triage` |
| `references/record.md` | Who changes the catalog and how | Mode `record`, or any wish to change this skill |
| `references/log.md` | Every approved catalog change, newest first | Mode `record`; when asked how a decision came about |
| `templates/` | Process files, scripts and config with placeholders (table in `references/new-app.md` → Copy the templates) | Mode `new`; `align` diffs against it |
| `scripts/` | `drift.ts` (an app's process files against `templates/`), `unused-commands.ts` (registered Tauri commands no page names); run with `bun`, the app's folder as argument | `align` (and so `upgrade`) |

## Modes

Pick the mode from the request; ask only when it is unclear.

- **new**: set up a new app. Follow `references/new-app.md`.
- **align**: compare an existing app (default: the current repository) with the catalog and write a
  modernization plan for a later session. Follow `references/align.md`. It writes the plan only.
- **upgrade**: move the app to a newer Burrow tag (or adopt Burrow for the first time): the align audit
  first, then the changelog's Migration and Behavior changes, in one phased plan. Follow
  `references/upgrade.md`.
- **triage**: sort the owner's list of change requests and bug reports by where each is fixed (Burrow's
  shared code, the catalog, the app's plan, a question) and act where the session runs. Follow
  `references/triage.md`.
- **record**: propose a change to the catalog, `ux.md`, `apps.md` or the templates. Follow
  `references/record.md`.
- **review**: review an app for security, bugs, performance and architecture, fix what is clear, and write
  `review-<app>.md`. Follow `references/hardening.md` → Mode: review. It runs in the app's own process.
- **question**: answer from the catalog, citing slugs and reference files; open the reference app's code
  when the answer needs detail. No files change.

## Who changes the catalog

The files of this skill are the owner's single source for every app. A session working on Burrow changes
them on its own recommendation, logs each change and reports it afterwards; the owner corrects what is off
later (`references/record.md`). A session setting up or aligning an app never edits them: it names
catalog-worthy findings as candidates for a Burrow session.

## Working with the apps

- The apps live under `~/Coding/Personal/` (`references/apps.md`). Read them for reference
  code; write only to the app the task is about, inside its own process (its `CLAUDE.md`, rules, `ship-step`).
- Shared code lives in Burrow, this plugin's repository (`../burrow`: `ui/`, `crates/`; `docs/ui.md` and
  `docs/crates.md` list every export). Where Burrow ships a module, an app uses it by tag instead of copying
  it from a sibling.
- The catalog names a reference for each decision. Paths drift: confirm a file exists before pointing
  a plan or a copy at it, and prefer the symbol name over the path when they disagree.
- Each app numbers its ADRs itself; an ADR that inherits a family decision names the slug under Status.
- Demo data only: nothing written into any repo (plans, ADRs, docs, templates) may carry the owner's real
  data, names, customers, paths under the home folder or tokens.

## Keeping the catalog true

The catalog is only useful while it matches the apps. Each app's `ship-step` asks the owner whether a new
ADR is a family decision; the align mode lists catalog candidates; the owner decides. A Choice entry lists
every option an app took, so "deviation" means a reasoned choice, not drift.
