# burrow-core

App-agnostic Rust infrastructure without a Tauri dependency, so it compiles fast, tests without a window and
survives Tauri upgrades unchanged (ADR 0005).

Belongs here: code every app needs that touches only the standard library, serde and macOS system APIs.
Planned modules and their source apps are in [docs/roadmap.md](../../docs/roadmap.md).

Not here: anything that names a Tauri type (that is `burrow-tauri`), any HTTP client, any app's domain.
