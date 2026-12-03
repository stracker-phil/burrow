# Roadmap

What is still to do: the next steps, the modules that may move in, and the plugin's open items. What Burrow
has is in [ui.md](ui.md) and [crates.md](crates.md), what each release brought in `CHANGELOG.md`, and what an
app changes when it adopts in [adoption-notes.md](adoption-notes.md). A row leaves this page when its work
lands; [extracting.md](extracting.md) is the procedure.

## Next

| # | Step | Notes |
|---|---|---|
| 1 | Look at every component in the playground, in both schemes, and click each control twice | Several look changes showed only in an app's running build |
| 2 | Taskboard, TimeTracker and Claude Manager move to the newest tag through the plugin's `upgrade` mode | What the mode misses goes into `upgrade.md` |
| 3 | Hamster, then Launcher, Daybook and DataBee adopt | One plan per app, from the start prompt in [adopting.md](adopting.md); what does not fit comes back here as a change and a new tag. DataBee is the oldest and has the most to rename |

## Candidates

What another app would use as is, not in Burrow yet. Each moves in with the first app that adopts the
modules around it, or sooner when an app asks for it. Paths are relative to each app's folder.

| Candidate | In | What holds it back |
|---|---|---|
| A tray from `plan` and `update_from` | Launcher, TimeTracker, Daybook `tray.rs` | A tray changes labels in place (a timer, a status line) and a label change is a rebuild today; needs a label in `ItemChange`, and building or refilling any `Menu`, not only the bar |
| A list refilled in place at a menu's top level | Claude Manager (Preview's "Include <source>" checks) | Refills work inside a `Submenu` only; a changed set at the top level rebuilds the bar. Needs the menu model to address a run of items in a menu |
| One menu item shared by several commands | DataBee (`MenuSlot::Shares`) | `MenuSpec` has no item several commands share |
| A menu override the item can't carry falls back to the default | Claude Manager | The plan shows such a key after the label; recording refuses those keys meanwhile, so Settings never stores one |
| Paused keys and macOS's own menu items; `check_key` and a bare F-key | Claude Manager | Pausing leaves the system items' keys alone and a bare F-key passes; decide with the menu work above |
| Page-command families (`go.source.<key>`, `go.location.<key>`) | Claude Manager | The registry knows single ids; a command per entry, registered again when the list changes, works meanwhile |
| Pane limits that arrive later, saved by Rust | Claude Manager (`usePaneLayout`) | `usePaneSize` takes `min` and `max` up front and stores through the app |
| `ErrorClass` telling a read-only store from a disabled command; field errors through `from_burrow_errors!` | Claude Manager | A change to the error contract every app maps; waits until a second app needs the split |
| The CLI frame: clap, exit codes, `--json`, reply printing | all; Taskboard `cli/reply.rs` | Each is tied to its message enum; the shared part is the exit codes and Taskboard's reply printer |
| Window helpers: hide on close, Dock reopen, `page_command` emit; a non-activating panel | most (Taskboard `window/mod.rs`); Launcher, Daybook, TimeTracker for the panel | Differ by tray and Dock behavior |
| A window snapshot for the dev scripts | Claude Manager, Hamster, Daybook | Not compared |
| `data-*` pass-through on shared controls | DataBee and Daybook (their Stage) | No component passes attributes through |
| Chrome that scales with the text size | DataBee, TimeTracker | Shared CSS has px sizes outside `metrics.css`; an app that zooms needs them as tokens |
| `Modal` variants (`panel`, `bare`), a sheet's own accent | DataBee | Compare DataBee's with TimeTracker's own panel first |
| A check that every registered Tauri command has a caller | none yet | New |
| A tile with a letter, emoji or icon on a color, and its picker | Taskboard (`look.rs`, `components/look/`) | Compare the tiles of Launcher and Daybook |

## Plugin

| Item | Direction |
|---|---|
| Generic agents (`ci`, `write-ts-unit-test`, `write-rust-unit-test`, `review-code-cleanliness`) | into the plugin, reading the app's commands from its `CLAUDE.md`; the per-app copies go. Renames them in every app (`ci` becomes `burrow:ci`), so each app's rules and templates change in the same step |
| `clean-up-code` skill | into the plugin as is |
| Shared scripts | `release.sh`, `install.sh` and the signing scripts into the plugin, configured by bundle id; an "adopt step" skill with the rules every adoption step repeats |
| Dev hooks over the debug socket | `menu dump` (the plan as JSON), `menu click <id>` (through `MenuBar::clicked`), `screenshot <window label>`, `key <chord>`, in `burrow-tauri`'s `dev`; one `burrow dev` CLI that finds the debug app by bundle id, instead of AppleScript (which matched the release app by process name) and `pgrep` patterns that miss launches with options |
| Template drift check | a quick plugin command that compares an app with `templates/`; `align` covers it inside a full audit |
