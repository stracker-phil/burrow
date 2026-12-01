# Crates reference

What `burrow-core` and `burrow-tauri` make `pub`, by module. For an agent in an app: an app keeps its own
module path as a re-export (`pub use burrow_core::lock::*;` in `src/lock.rs`), so its call sites stay as they
are, and deletes its copy and that copy's tests.

Shared modules never see an app's error type. One that can fail returns its own error (`SaveError`), and the
app converts it once (`impl From<SaveError> for AppError`), in its own words and language.

## `burrow-core` (no Tauri)

| Module | Items | Use |
|---|---|---|
| `lock` | `MutexExt::lock_unpoisoned`, `RwLockExt::{read_unpoisoned, write_unpoisoned}` | Lock access that survives a poisoned lock; for values updated in a single call |
| `fs` | `create_private_dir(dir)` | Creates a folder 0700 and tightens an existing one (config dir, log dir) |
| | `write_atomic(path, bytes, mode)` | A new, randomly named temp file beside `path`, fsync, rename; never writes through a planted link |
| `json_file` | `JsonFile::{new, read_only, path, load, save}` | A private JSON document: a missing file loads `T::default()`, a broken one is moved aside to `<name>.<UTC stamp>.corrupt`, `save` writes 0600 atomically in a 0700 folder |
| | `SaveError::{Unreadable(path), ReadOnly(path), Io(error)}` | `Unreadable`: the broken file could not be moved aside, so it is not overwritten. `ReadOnly`: a save through `JsonFile::read_only`, which also never moves a file aside |
| `json_store` | `JsonStore::{open, open_with(path, repair)}` | A `JsonFile` with its value in memory, for the app's own process; `repair` shapes the loaded value. Clones share the value |
| | `JsonStore::open_read_only(path, repair)` | For a second process (CLI, MCP server, helper): never moves a file aside or writes; a changing update fails with `SaveError::ReadOnly` |
| | `read(f)`, `update(f)`, `update_async(f)` | `update` is the one way to change the value: `f` changes a copy, the copy is saved, then swapped in, so a failed save or a panic keeps the old value; an unchanged value is not written. `update_async` saves on tokio's blocking pool, for async commands |
| `log_text` | `sanitize_log_text(text)` | Bounds outside text to 4096 bytes and escapes line breaks before it is logged |
| `no_network` | `NETWORK_CRATES`, `declared_network_dependencies(manifest_text)`, `resolved_network_crates(manifest_path)` | The check behind an app's network decision; see below |
| `test_util` (feature `test-util`) | `temp_config_dir()` | A private temp folder standing in for the config dir, in tests |

### The no-network test in an app

```rust
// src-tauri/tests/no_network.rs
use burrow_core::no_network::{declared_network_dependencies, resolved_network_crates};
use std::path::Path;

#[test]
fn no_network_crate_is_declared_or_resolved() {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
    let text = std::fs::read_to_string(&manifest).unwrap();
    assert_eq!(declared_network_dependencies(&text), Vec::<String>::new());
    assert_eq!(resolved_network_crates(&manifest).unwrap(), Vec::<String>::new());
}
```

An app with a network decision (Taskboard's Jira gateway) compares with the crates that decision allows
instead of the empty list. Burrow checks itself the same way (`crates/burrow-core/tests/no_network.rs`).

## `burrow-tauri` (Tauri 2)

| Module | Items | Use |
|---|---|---|
| `navigation` | `guard()` | A plugin that keeps every webview on the app's own pages: `.plugin(burrow_tauri::navigation::guard())` |
| | `is_app_page(url)` | The rule itself: the bundled pages, and in debug builds the dev server on port 1420 |

## Adding a module

[extracting.md](extracting.md). A module without a Tauri type goes to `burrow-core` (tokio is allowed there, ADR 0005); whatever differs per app
comes in as an argument, a generic parameter or a trait (ADR 0007).
