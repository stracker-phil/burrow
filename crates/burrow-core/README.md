# burrow-core

App-agnostic Rust infrastructure without a Tauri dependency, so it compiles fast, tests without a window and
survives Tauri upgrades unchanged (ADR 0005).

Belongs here: code every app needs that touches only the standard library, serde and macOS system APIs.
Planned modules and their source apps are in [docs/roadmap.md](../../docs/roadmap.md).

Not here: anything that names a Tauri type (that is `burrow-tauri`), any HTTP client, any app's domain.

| Module | Holds | From |
|---|---|---|
| `lock` | `MutexExt::lock_unpoisoned`, `RwLockExt::{read_unpoisoned, write_unpoisoned}`: lock access that survives a poisoned lock | all apps, identical |
| `fs` | `create_private_dir` (0700, tightens an existing folder), `write_atomic(path, bytes, mode)` (random new temp file, fsync, rename) | TimeTracker's writer |
| `json_file` | `JsonFile`: a missing file loads the default, a broken one is moved aside to `<name>.<stamp>.corrupt`, a save is atomic and private; `SaveError` for the app to turn into its own error | all apps |
| `log_text` | `sanitize_log_text`: bounds outside text and escapes line breaks before it is logged | all apps, identical |
| `test_util` | `temp_config_dir()` for tests; in an app behind the `test-util` feature | all apps, identical |
