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

### Page

| Candidate | Copies | Holds it back |
|---|---|---|
| Launch at login with optimistic state | `LaunchAtLoginSwitch.tsx` in Daybook and TimeTracker | the state moving into `LaunchAtLoginRow` |
| Palette rows from the menu plan | The menu plan as palette rows in Taskboard, Claude Manager, Launcher, TimeTracker (each with its own `MenuCommand`) | a `MenuCommand` from `Plan::items()` (label, command, accelerator, `checked`, `enabled`) crossing IPC as `MenuShortcut` does, in one key notation |
| Sidebar surface and metrics | `.sidebar__body` and `.sidebar__footer` padding (5 apps), `background: var(--sidebar-bg)` (4), the strip at toolbar height (3) | a sidebar surface token in the contract (breaking: every palette) |
| Toasts above a status bar | Taskboard, DataBee, TimeTracker move the stack | a bottom inset apart from `--toasts-inset` |

### Rust

| Candidate | Copies | Holds it back |
|---|---|---|
| Small commands every app has | `open_log_folder`, `open_data_folder`, `log_frontend_error`, `launch_listen`, `launch.rs` around `LaunchQueue`, the file-panel wrapper, `ChosenSavePaths` (TimeTracker, DataBee) | generic over the app's event type |
| Global hotkeys, tray scaffolding, Dock icon toggle, screen under the pointer | Launcher `global_shortcut.rs`, Daybook `shortcuts/mod.rs`, TimeTracker `timers/shortcut.rs`; Daybook `window/display.rs` = TimeTracker `timers/screen.rs` | the global-shortcut plugin behind a feature |
| Localized dates through `NSDateFormatter` | TimeTracker, Hamster, Claude Manager, Daybook | an `objc2` feature |

## Plugin

| Item | Direction |
|---|---|
| Dev hooks over the debug socket | `menu dump` (the plan as JSON), `menu click <id>` (through `MenuBar::clicked`), `screenshot <window label>`, `key <chord>`, in `burrow-tauri`'s `dev`; one `burrow dev` CLI that finds the debug app by bundle id, instead of AppleScript (which matched the release app by process name) and `pgrep` patterns that miss launches with options |
