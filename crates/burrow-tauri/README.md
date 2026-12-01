# burrow-tauri

The Rust infrastructure that needs Tauri 2 (ADR 0005), generic over what differs per app: an app keeps its
own identity, messages, commands and menus; this crate keeps the plumbing.

| Module | Holds |
|---|---|
| `navigation` | `guard()`: a plugin that keeps every webview on the app's own pages; `is_app_page(url)` |
| `log` | The log plugin with the family's settings, a private log folder before it starts, the app's level |
| `menu` | The menu bar from a table of command ids (`MenuSpec`, `plan`), updated in place on the main thread (`MenuBar`) |

How an app uses each module: [docs/crates.md](../../docs/crates.md).
