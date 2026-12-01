# burrow-tauri

The Rust infrastructure that needs Tauri 2: the single instance and the CLI that asks the running app over a
Unix socket, the webview navigation guard, window placement, and the command bus (ADR 0005).

Generic over what differs per app: the IPC message enum, the command host, the app's identity. An app keeps
its own message variants, commands and menus; this crate keeps the plumbing.

Planned modules and their source apps are in [docs/roadmap.md](../../docs/roadmap.md).
