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
| Autosave outside React, flushed on unload | Daybook, TimeTracker, DataBee `viewState.ts` slices hand-roll the debounce; Claude Manager `list/useUiStateSync.ts` has no unload flush | `useAutosave`'s own flush on hide and quit comes first |
| Accent swatches | `AccentSwatches`/`AccentDot` in Daybook, TimeTracker, DataBee `components/Accent.tsx`; Taskboard `components/look/LookEditor.tsx`; Launcher `main/detail/IconPicker.tsx` | the swatch part of `AccentRow` split out |
| `useLook({ schemes, accent, textSize })` over a system-dark hook | Daybook `lib/theme.ts`, TimeTracker `lib/appearance.ts`, DataBee `lib/theme.ts` | the three agree on what a look holds |
| A recorded command wrapper | `recorded(command)` around `recordCommand` in all seven | `registerPageCommands(list, { record: true })` or an exported `recorded()` |
| Settings window commands | `settings.search` (⌘F) and `settings.close` (Escape) page commands in five apps | `settingsWindowCommands({ close })` |
| `setMenuKeys` from a `MenuShortcut[]` | `setMenuKeys(Object.fromEntries(list.map(…)))` in Taskboard, Daybook, Claude Manager | an overload that takes the list |
| Launch at login with optimistic state | `LaunchAtLoginSwitch.tsx` in Daybook and TimeTracker | the state moving into `LaunchAtLoginRow` |
| A pop-up button driver for tests | Daybook `test/popUp.ts`, Hamster `test/popup.ts`, TimeTracker `test/menus.ts` (two read `.popup-button__value`) | one signature for the three |
| Palette glue | `parsePrefix` in Taskboard, Launcher, Claude Manager; Settings pages and the menu plan as palette rows in four apps | the menu plan's palette rows from Rust (`Plan::items()`) in one key notation |
| CSS utilities and control variants | `.grow-text`, `.spacer`, a skeleton pulse (DataBee `Loading.tsx`, Taskboard `BodySkeleton.tsx`), checkbox and inline-switch styles; `.btn:hover`, a small button size, `.btn--danger` filled, `.icon-btn:disabled` | a look decision in `ux.md` for each |
| Sidebar surface and metrics | `.sidebar__body` and `.sidebar__footer` padding (5 apps), `background: var(--sidebar-bg)` (4), the strip at toolbar height (3) | a sidebar surface token in the contract (breaking: every palette) |
| Toasts above a status bar | Taskboard, DataBee, TimeTracker move the stack | a bottom inset apart from `--toasts-inset` |

### Rust

| Candidate | Copies | Holds it back |
|---|---|---|
| The launch front half and CLI skeleton | `instance.rs` (`ask`, `print_error`, `print_result`), `fail`, `config_dir()`, the `LogLevel` enum in all seven | the app name, lock and socket names and a render closure as parameters |
| Usage wrapper | `usage.rs` (`record_command`, `record_window`, `usage_record`, `show_folder`, `launch_how`) in all seven | TimeTracker's `show_folder` creating a 0755 folder is fixed on the way |
| Standard bus commands and the menu refresh glue | `bus/commands.rs` in Taskboard, Claude Manager, Launcher, TimeTracker, Daybook | one set of ids (`app:data`, `app:usageLog`) |
| `Remote` handler shell and standard IPC messages | `struct Remote(AppHandle)` and `quit_after_reply` in six apps; the page bridge (`PendingReplies`, `remote_reply`) in Daybook, DataBee, TimeTracker | DataBee's `Result<Value, String>` replies |
| Small commands every app has | `open_log_folder`, `open_data_folder`, `log_frontend_error`, `launch_listen`, `launch.rs` around `LaunchQueue`, the file-panel wrapper, `ChosenSavePaths` (TimeTracker, DataBee) | generic over the app's event type |
| `UndoStack<T>` | Hamster `db/undo.rs`, TimeTracker `recordings/undo.rs`, Launcher `data/undo.rs` | Launcher's pop-before-revert loses an entry on a failed revert |
| Global hotkeys, tray scaffolding, Dock icon toggle, screen under the pointer | Launcher `global_shortcut.rs`, Daybook `shortcuts/mod.rs`, TimeTracker `timers/shortcut.rs`; Daybook `window/display.rs` = TimeTracker `timers/screen.rs` | the global-shortcut plugin behind a feature |
| Private SQLite file modes | Taskboard, Hamster, TimeTracker (0600 on the file, `-wal`, `-shm`) | driver-free; Taskboard chmods after open |
| Localized dates through `NSDateFormatter` | TimeTracker, Hamster, Claude Manager, Daybook | an `objc2` feature |
| Link allowlist | Taskboard `links.rs`, TimeTracker `deep_link.rs`, Launcher `bus/links.rs` (bus `meta`) | the bus `meta` form the others adopt |
| Notification permission | Daybook `notify/`, Hamster `platform/notifications.rs` | `objc2-user-notifications` behind a feature |

## Plugin

| Item | Direction |
|---|---|
| Dev hooks over the debug socket | `menu dump` (the plan as JSON), `menu click <id>` (through `MenuBar::clicked`), `screenshot <window label>`, `key <chord>`, in `burrow-tauri`'s `dev`; one `burrow dev` CLI that finds the debug app by bundle id, instead of AppleScript (which matched the release app by process name) and `pgrep` patterns that miss launches with options |
