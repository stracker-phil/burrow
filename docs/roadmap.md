# Roadmap

Burrow's own open work: the modules that may move in, each waiting on what the row says holds it back, and
the plugin's open items. Work in the apps (upgrades, adoptions) is not listed here: [adopting.md](adopting.md)
has the order and the start prompt. What Burrow has is in [ui.md](ui.md) and [crates.md](crates.md), what each
release brought in `CHANGELOG.md`, and what an app changes when it adopts in
[adoption-notes.md](adoption-notes.md). A row leaves this page when its work lands;
[extracting.md](extracting.md) is the procedure.

## Candidates

What another app would use as is, not in Burrow yet. Each moves in with the first app that adopts the
modules around it, or sooner when an app asks for it. Paths are relative to each app's folder.

| Candidate | In | What holds it back |
|---|---|---|
| A tray from `plan` and `update_from` | Launcher, TimeTracker, Daybook `tray.rs` | A tray changes labels in place (a timer, a status line) and a label change is a rebuild today; needs a label in `ItemChange`, and building or refilling any `Menu`, not only the bar |
| One menu item shared by several commands; an item that shows another command's key (`Item::key_of`) | DataBee (`MenuSlot::Shares`), TimeTracker (`BORROWED_KEYS`, `SHARED_ACCELERATORS`) | `MenuSpec` has no item several commands share and no borrowed key; decide with the menu work above |
| A non-activating panel (an `NSPanel` subclass that takes keys without activating the app) and its parts (`PanelInput`, `PanelList`, `PanelFooter`, `PanelSegmented`, `useTabTrap`), with `Palette` as one panel view | Launcher (`window/native.rs`), Daybook (`window/panel/native.rs`, `PanelApp`, ADR 0028), TimeTracker (`timers/panel.rs`) | Class name, level and behavior flags differ; whether `Palette`'s refocus on window `focus` holds in a non-activating panel is untested |
| A window snapshot for the dev scripts; `eval` that returns its value; computed styles of a selector | Claude Manager, Hamster, Daybook, TimeTracker | Through WKWebView's `takeSnapshot`, so a covered window works; with the dev hooks under Plugin |

## Plugin

| Item | Direction |
|---|---|
| Generic agents (`ci`, `write-ts-unit-test`, `write-rust-unit-test`, `review-code-cleanliness`) | into the plugin, reading the app's commands from its `CLAUDE.md`; the per-app copies go. Renames them in every app (`ci` becomes `burrow:ci`), so each app's rules and templates change in the same step |
| `clean-up-code` skill | into the plugin as is |
| Shared scripts | `release.sh`, `install.sh` and the signing scripts into the plugin, configured by bundle id; an "adopt step" skill with the rules every adoption step repeats |
| Dev hooks over the debug socket | `menu dump` (the plan as JSON), `menu click <id>` (through `MenuBar::clicked`), `screenshot <window label>`, `key <chord>`, in `burrow-tauri`'s `dev`; one `burrow dev` CLI that finds the debug app by bundle id, instead of AppleScript (which matched the release app by process name) and `pgrep` patterns that miss launches with options |
