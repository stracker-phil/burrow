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
| The non-activating panel's page parts (`PanelInput`, `PanelList`, `PanelFooter`, `PanelSegmented`, `useTabTrap`), with `Palette` as one panel view | Daybook (`PanelApp`, ADR 0028), Launcher, TimeTracker | Whether `Palette`'s refocus on window `focus` holds in a non-activating panel is untested; the window side is `burrow-tauri`'s `panel` |

## Plugin

| Item | Direction |
|---|---|
| Dev hooks over the debug socket | `menu dump` (the plan as JSON), `menu click <id>` (through `MenuBar::clicked`), `screenshot <window label>`, `key <chord>`, in `burrow-tauri`'s `dev`; one `burrow dev` CLI that finds the debug app by bundle id, instead of AppleScript (which matched the release app by process name) and `pgrep` patterns that miss launches with options |
