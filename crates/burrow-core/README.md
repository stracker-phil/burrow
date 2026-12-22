# burrow-core

App-agnostic Rust infrastructure without a Tauri dependency, so it compiles fast, tests without a window and
survives Tauri upgrades unchanged (ADR 0005).

Belongs here: code every app needs that touches only the standard library, serde and macOS system APIs.
How an app uses each module: [docs/crates.md](../../docs/crates.md).

Not here: anything that names a Tauri type (that is `burrow-tauri`), any HTTP client, any app's domain.

| Module | Holds |
|---|---|
| (crate root) | `VERSION`: Burrow's version, the tag an app pins |
| `lock` | `MutexExt`, `RwLockExt`, `CondvarExt`: lock access that survives a poisoned lock; `ClearOnDrop` for busy flags |
| `fs` | `create_private_dir` (0700, tightens an existing folder), `write_atomic` and `write_atomic_keeping_mode` (random new temp file, fsync, rename), `write_new` (a file that must not exist yet), `is_temp_file` |
| `json_file` | `JsonFile`: a missing file loads the default, a broken one is moved aside to `<name>.<stamp>.corrupt`, a save is atomic and private; `SaveError` for the app to turn into its own error |
| `json_store` | `JsonStore`: a `JsonFile` with its value in memory; `update` saves before it commits and takes in a change made outside first, `open_read_only` for a second process, `coalescing` for UI state, unknown fields and newer files kept |
| `error` | `ErrorClass`, `Classified`, `from_burrow_errors!`: Burrow's errors into the app's in one mapping |
| `error_json` | `ErrorJson`, `FieldJson`: the family's error shape on the wire, `{ kind, message, field? }` |
| `bus` | `CommandBus`: the app's commands by id, with families, enabled and checked checks, generic over host, error and title type; `bus::standard`: the ids of the standard commands |
| `cli` | The launch front half: `CliOutcome` and its dispatch, `ask` and the printing of a reply, `LogLevel`, `config_dir`, `fail` |
| `instance`, `ipc` | One instance per app (`forward_or_lock`) and its CLI over a private Unix socket (`bind`, `serve`, `request`) |
| `remote` | `IpcError`: a failed request's reply, `{ kind, message }`; `QUIT_DELAY` |
| `keys`, `keybindings` | Key bindings as text (`Chord`, `normalize`) and the owner's bindings in a file (`KeybindingsStore`, `KeyEdit`) |
| `lenient` | Serde helpers that load a default for one unreadable field or drop one unreadable list entry |
| `pending`, `launch` | `PendingReplies` (requests awaiting a reply by id) and `LaunchQueue` (launch messages held until the page listens) |
| `paths` | `tilde`, `tilde_in`: a path under the home folder as `~/…`, alone or inside a text |
| `sqlite_file` | `make_private`, `files`, `remove`: a SQLite file and its `-wal` and `-shm` readable by the owner only, named and removed together |
| `undo` | `UndoStack<T>`: the undo and redo history of one run, bounded |
| `log_dir` | `prepare`: a private log folder with private log files |
| `log_file` | `RotatingLog`: a log file that stays 0600 through its rotations |
| `process` | `Run`: another program with a timeout, capped output and the tool folders on `PATH`, stopped with its process group; `stop_all` at quit |
| `secrets` | `Secret`, `SecretStore`, `Keychain`, `Remembered`, `MemorySecrets`: secrets in the login Keychain that never show in logs |
| `status` | `StatusGroup`, `StatusRow`, `CliLink`: a Status page as data for `DiagnosticsGroups` |
| `task` | `restart_on_panic`: a background loop that starts again after a panic |
| `usage` | `UsageLog`, `UsageEvent`: the usage log, one JSON line per thing the owner did, ids and kinds only |
| `log_text` | `sanitize_log_text`: bounds outside text and escapes line breaks and control characters before it is logged |
| `chosen_paths` | `ChosenPaths`: the paths a save or folder panel answered, each allowing one write |
| `dates` | Feature `dates`: dates and times written by macOS's `NSDateFormatter` for a locale |
| `links` | `is_web_url`: an `http`/`https` address with a host and no credentials, the only kind the browser gets |
| `panic_log` | `install_hook`: every panic logged with its message, place and thread |
| `no_network` | `declared_network_dependencies`, `resolved_network_crates`, `NETWORK_CRATES`: the check behind an app's network decision |
| `watch` | `FolderWatch`: folders watched for changed files, reported in batches; behind the `watch` feature |
| `test_util` | `temp_config_dir()` for tests; in an app behind the `test-util` feature |
