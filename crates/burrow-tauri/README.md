# burrow-tauri

The Rust infrastructure that needs Tauri 2 (ADR 0005), generic over what differs per app: an app keeps its
own identity, messages, commands and menus; this crate keeps the plumbing.

| Module | Holds |
|---|---|
| `navigation` | `guard()`: a plugin that keeps every webview on the app's own pages; `is_app_page(url)` |
| `log` | Logging in one plugin: a private log folder, the family's settings, the app's level, records from before the builder kept, panics logged |
| `menu` | The menu bar from a table of command ids (`MenuSpec`, `plan`), updated in place on the main thread (`MenuBar`), with data-driven submenus and the Shortcuts listing |
| `hotkeys` | Feature `global-shortcut`: system-wide keys, checked in every build and registered in release builds only |
| `launch` | `PageLaunches`: the app's launch events held until the page listens, then emitted to its window |
| `folders` | `reveal`, `reveal_log_folder`: the app's folders in Finder |
| `file_panel` | Feature `dialog`: the native file panels, awaited |
| `screens` | Feature `screens`: the screens and the pointer, and where a window goes on them |
| `task` | `supervise`: `restart_on_panic` spawned on Tauri's runtime |
| `usage` | `manage`, `record`, `record_command`, `set_enabled`, `folder`, `close`: the usage log as Tauri state; a no-op while none is managed |
| `remote` | `quit_after_reply`: the app exits once the reply to `quit` went out |
| `notifications` | Feature `notifications`: what System Settings allows the app's notifications, and macOS's question |
| `settings_window` | `SettingsWindow`: built on first use, hidden instead of closed, opened at a page |
| `window` | `MainWindow`: shown, hidden instead of closed, asked to run a page command; the window in front; `run_event`, the run-loop arms every app has; `bring_to_front`, `set_dock_icon` |
| `window_frame` | `FrameMemory`, `restore`: a window's frame kept between launches, put back while it is still on a screen |
| `panel` | Feature `panel`: a window as a non-activating `NSPanel` that takes the keys without activating the app |
| `autostart` | Launch at login through a LaunchAgent, release builds only |
| `dev` | Debug builds: window frame and background launch from the environment, JS evaluation in a window; with feature `webkit`, a window's snapshot and a script's value |

How an app uses each module: [docs/crates.md](../../docs/crates.md).
