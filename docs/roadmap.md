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
| A list refilled in place at a menu's top level | Claude Manager (Preview's "Include <source>" checks) | Refills work inside a `Submenu` only; a changed set at the top level rebuilds the bar. Needs the menu model to address a run of items in a menu |
| One menu item shared by several commands; an item that shows another command's key (`Item::key_of`) | DataBee (`MenuSlot::Shares`), TimeTracker (`BORROWED_KEYS`, `SHARED_ACCELERATORS`) | `MenuSpec` has no item several commands share and no borrowed key; decide with the menu work above |
| A menu override the item can't carry falls back to the default | Claude Manager | The plan shows such a key after the label; recording refuses those keys meanwhile, so Settings never stores one |
| Paused keys and macOS's own menu items; `check_key` and a bare F-key | Claude Manager, TimeTracker | Pausing leaves the system items' keys alone, `check_key` doesn't know them (⌘H, ⌘M, ⌃⌘F) and a bare F-key passes; decide with the menu work above |
| The page's menu report: enabled and checked of `page:` items per window, sent on store, focus and query changes; the plan says which `page:` ids it holds | TimeTracker (`menu/sync.rs`, `commands/menu.ts`), every app with `page:` items | Spans both packages and the focused-window targeting; compare with Taskboard's and Daybook's sync first |
| Page defaults in `KeyEdit`: the page's default keys reach Rust, so an override equal to its default drops there | TimeTracker (`shortcutEdits.ts`), Claude Manager, Taskboard | `KeyDefaults::with` holds Rust's defaults only; needs the page's registry sent over IPC |
| Page-command families (`go.source.<key>`, `go.location.<key>`) | Claude Manager | The registry knows single ids; a command per entry, registered again when the list changes, works meanwhile |
| Pane limits that arrive later, saved by Rust | Claude Manager (`usePaneLayout`) | `usePaneSize` takes `min` and `max` up front and stores through the app |
| `ErrorClass` telling a read-only store from a disabled command; field errors through `from_burrow_errors!` | Claude Manager, DataBee (`SecretError::Keychain` vs `SaveError::ReadOnly`) | A change to the error contract every app maps; meanwhile a hand-written `From` for the one error that needs its own variant, beside the macro line for the rest |
| The CLI frame: clap, exit codes, `--json`, reply printing | all; Taskboard `cli/reply.rs` | Each is tied to its message enum; the shared part is the exit codes and Taskboard's reply printer |
| Window helpers: hide on close, Dock reopen, `page_command` emit; a non-activating panel and its parts (`PanelInput`, `PanelList`, `PanelFooter`, `PanelSegmented`, `useTabTrap`), with `Palette` as one panel view | most (Taskboard `window/mod.rs`); Launcher, Daybook (`PanelApp`, ADR 0028), TimeTracker for the panel | Differ by tray and Dock behavior; whether `Palette`'s refocus on window `focus` holds in a non-activating panel is untested |
| A window snapshot for the dev scripts; `eval` that returns its value; computed styles of a selector | Claude Manager, Hamster, Daybook, TimeTracker | Through WKWebView's `takeSnapshot`, so a covered window works; with the dev hooks under Plugin |
| A confirmation that stays open while its action runs (`busy`, the error in place) | TimeTracker (`MoveSheet`, `OverlapDialog`), Daybook (wizard, calls) | `confirm()` answers and closes; a busy state changes its contract from an answer to a run |
| Fields with a parser and a step: `useDraft`/`TimeField` take `parse(text)` (also async), ↑↓ by a step, and a settled promise a save awaits | TimeTracker (`TimeField`), Taskboard, Daybook (also `DaysField`, `TimeRangeField`, `ColorField`) | Compare the three apps' time and date fields first; a weekday picker and a time range suit any app with routines or work hours |
| A searchable menu that can create an entry, and a combobox on it | TimeTracker pickers, Taskboard tags, Launcher | `openMenu({ search })` filters only; needs a create row and a field-anchored variant |
| `PopUpButton` action rows, captions, key hints and the toolbar look | Claude Manager (toolbar project and profile buttons) | A pop-up is a value choice; a toolbar menu button is `openMenu` on a button today |
| A date formatter like `NSDateFormatter`, with a fixed form under `test-util` | Claude Manager (`time_format.rs`), TimeTracker (`calendar/locale.rs`) | Needs Objective-C bindings in `burrow-core`; compare the two apps' first |
| `timeAgo` for future times ("in 3 d") and in steps without dates (d, mo, y) | DataBee (`relativeTime`) | Rounds where `timeAgo` floors; compare with the other apps' relative times |
| Settings saved against a base: the page's edit applied to the current model, not over it | Daybook (`update_settings`) | `JsonStore::update` with a patch closure already applies to the current value; compare how the other apps send settings before adding a merge |
| A bus run that knows its caller, and a status the page decides | DataBee (`bus/mod.rs`, `runMenuCommand`) | A menu click forwards to the page while the CLI waits for its answer; changes `Run` for every app |
| Notification settings as a Status row (authorization, alert style) | Daybook | Needs `UNUserNotificationCenter` bindings in `burrow-tauri` |
| Deep links: parse, log an unknown action unnamed, hand to the bus | Daybook (`deep_link.rs`) | Compare Taskboard's and Launcher's |
| Zoom commands (⌘=, ⌘-, ⌘0) over `applyTextSize` | Daybook | Check that every app with a text size wants the same three |
| The usage log writer (catalog `usage-log`): events from the Rust bus and the page's command runner, navigation and overlays into monthly JSONL | no app yet | The first app builds it on its bus; the page runner then needs to know how a command came (`via`) |
| Settings fields Daybook adds: `Checkbox`, `FormRow`, `LeadSwitch`, `ColorField`, `AccentDot` | Daybook (`components/settings/`) | One app so far; compare with the fields of Taskboard and TimeTracker when the parser fields above move in |
| A file watcher that batches changes with a maximum wait | Daybook (vault watcher), Claude Manager (file watching) | Compare the two first: a folder tree against single files |
| Global-shortcut notation (`shift+cmd+k`) to and from Burrow's `Mod+Shift+K` | Daybook (converts at the recorder) | Check Launcher's global shortcut first; then a converter, or `ShortcutsPage` storing a group in the plugin's form |
| A tile with a letter, emoji or icon on a color, and its picker | Taskboard (`look.rs`, `components/look/`) | Compare the tiles of Launcher and Daybook |

## Plugin

| Item | Direction |
|---|---|
| Generic agents (`ci`, `write-ts-unit-test`, `write-rust-unit-test`, `review-code-cleanliness`) | into the plugin, reading the app's commands from its `CLAUDE.md`; the per-app copies go. Renames them in every app (`ci` becomes `burrow:ci`), so each app's rules and templates change in the same step |
| `clean-up-code` skill | into the plugin as is |
| Shared scripts | `release.sh`, `install.sh` and the signing scripts into the plugin, configured by bundle id; an "adopt step" skill with the rules every adoption step repeats |
| Dev hooks over the debug socket | `menu dump` (the plan as JSON), `menu click <id>` (through `MenuBar::clicked`), `screenshot <window label>`, `key <chord>`, in `burrow-tauri`'s `dev`; one `burrow dev` CLI that finds the debug app by bundle id, instead of AppleScript (which matched the release app by process name) and `pgrep` patterns that miss launches with options |
