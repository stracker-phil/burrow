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
| `bus` | `CommandBus<H, E, T>::new(report)` | The app's commands by id, without a Tauri type: `H` is the host handlers act on (an `AppHandle`, a test double), `E` the app's error (`From<BusError>`), `T` the title type (`&'static str`, or a translated text so a missing translation does not compile). `report` gets every failure of `run` |
| | `Command::new(id, title)` → `.help`, `.hidden`, `.quits`, `.enabled_when`, `.checked_when`, `.run` / `.run_now` | One command. `.family(arg)` makes it a prefix family (`app:settings:<page>`) whose handler and checks get the argument (`.enabled_for`, `.checked_for`, `.choices`, `.argument_from_words`) |
| | `add`, `add_family`, `knows`, `info`, `family`, `state`, `is_enabled`, `is_checked`, `list(host)` | Registration and lookup; an exact id goes before a family, the longest prefix wins. `list` gives every command with its state now, for the palette |
| | `start(host, id)`, `run_or_err`, `run` | `start` refuses an unknown id or a disabled command with `E::from(BusError::Unknown \| Disabled)` before any work runs; `run` reports instead of returning |
| | `available(host)`, `CommandStatus` | The bus as "does it exist, is it enabled, is it checked", which the menu plan reads |
| `instance` | `forward_or_lock(config_dir, lock_name, socket, message, timeouts)` | The first thing a launch does: hand `message` to the running instance (`Launch::Forwarded`) or become it (`Launch::Owner(lock)`). A lock error is `LaunchError::Lock`: a launch never goes on unlocked. While another process holds the lock but does not answer yet, it waits up to `timeouts.startup` |
| | `lock(config_dir, lock_name)`, `InstanceLock` | The instance lock alone; `None` while another process holds it. Dropping the value releases it |
| `ipc` | `bind(socket, &lock)`, `serve(listener, handler, read_timeout)` | The owner's Unix socket: 0600 in a 0700 folder, a stale file replaced only with the lock, at most `MAX_CONNECTIONS` (32) at once, the peer's uid checked, one line of at most `MAX_MESSAGE_BYTES` (64 KiB) read within `read_timeout` |
| | `Handler` | The app's side: its `Message`, `Result` and `Error` types, `handle(message)`, `kind(message)` for the log, `malformed()` for a line it cannot read, and `keep_open(message)` to take a connection over after the reply (a `watch` stream) |
| | `try_forward(socket, message, timeout)`, `request(…)`, `open_request(…)` | The second process: a one-way message (`Forward::{Delivered, NoInstance, Rejected}`), a request with its `Result<R, E>` reply (`None` when nothing listens), and a request that keeps the connection for stream lines (`OpenReply`: the reply and a reader) |
| `keys` | `Chord::parse(binding)`, `.binding()`, `.accelerator()`, `.key()`, `.is_function_key()`, the modifier flags | One key with its modifiers, read from the stored form (`Mod+Shift+K`) or a Tauri accelerator in any case and order; for an app's own rules about which keys a command may take |
| | `normalize(binding)`, `effective_binding(command, default, overrides)`, `KeyOverrides` | The stored normal form; the binding a command has now; the owner's bindings by command id (`None` is "no key"), the map the menu plan takes |
| `keybindings` | `KeybindingsStore::open(path, renamed)` | The owner's bindings in a JSON file, read tolerantly: other spellings are normalised, an unreadable entry is dropped, ids in `renamed` move to their new name. Clones share the value |
| | `apply(&edit, &defaults)`, `apply_async(…)` | One change as one update and one save; `true` when something changed |
| | `KeyEdit::{set, clear, reset, reset_all, replace}`, `.taking_from(holders)`, `.apply_to(map, defaults)` | The change: a key equal to the default removes the override; `taking_from` leaves the named holders without that key in the same step (Reassign); `apply_to` applies the same rules to a map kept elsewhere |
| | `overrides()`, `effective(command, defaults)`, `holders(command, binding, defaults)` | Reads; `holders` names the other commands that hold a key, for "already used by" |
| | `KeyDefaults::new(table)`, `KeyError::{NoCommand, InvalidBinding, Save}`, `repaired(overrides, renamed)` | The app's default table; the store's error for the app to convert; the tolerant read as a function |
| `log_dir` | `prepare(dir, file_names)` | Makes the log folder 0700 and its log files 0600, creating the named ones without following a planted link |
| `log_text` | `sanitize_log_text(text)` | Bounds outside text to 4096 bytes and escapes line breaks before it is logged |
| `no_network` | `NETWORK_CRATES`, `declared_network_dependencies(manifest_text)`, `resolved_network_crates(manifest_path)` | The check behind an app's network decision; see below |
| `test_util` (feature `test-util`) | `temp_config_dir()` | A private temp folder standing in for the config dir, in tests |

### The socket's lines

One JSON line per connection. A bare message is one-way and answered `ok` before it is handled;
`{"id", "message"}` is answered with one `{"id", "ok", "result", "error"}` line. A line the server cannot read
is answered with the handler's `malformed()` error; an oversized, unfinished or late line gets no answer.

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
| `log` | `private_log_dir()`, `log_plugin()`, `init_logging(level)` | Three plugins, registered in this order: the log folder made private before the log file opens, the log plugin with the family's settings (stdout and a file, 5 MB, three files kept), the level the app chose |
| | `log_builder()` | The same settings unbuilt, for an app that adds a target or a module level |
| `menu` | `MenuSpec::new(title, entries)`, `MenuSpec::grouped(title, groups)`, `Item::new(label, command).key(binding).check()`, `Native::*`, `Entry` | The menu bar as a table the app builds in a function: items name command ids, `Native` holds the macOS items (`Native::Hide.with_text(…)` for a translated label) |
| | `plan(menus, commands, overrides)` → `Plan` | Pure: leaves out items of unknown commands and the separators and menus that leaves empty, and gives each item its state from the bus and its accelerator from the owner's bindings (`KeyOverrides`). `Plan::items()` feeds the palette |
| | `Plan::update_from(shown)` → `Update::{InPlace(changes), Rebuild}` | What it takes to get from the shown bar to this plan: per-item enabled and checked changes, or a rebuild when items, labels or keys differ |
| | `MenuBar::{new, begin, show(app, turn, plan), clicked(app, id)}` | The only code that calls Tauri's menu API, always on the main thread and never under a lock. `begin` before the state is read orders concurrent refreshes; `show` updates in place or rebuilds; `clicked` undoes macOS's own toggle of a check item |
| | `accelerator(binding)`, `menu_accelerator(binding)`, `effective_binding(command, default, overrides)` | A stored binding as Tauri accelerator text; a menu item gets one only for ⌘ or ⌃ combinations and function keys |

### Refreshing the menu bar

```rust
let turn = bar.begin();                       // before reading any state
let menus = menus(&place);                    // the app's table, from its current state
let plan = burrow_tauri::menu::plan(&menus, &bus.available(&app), &overrides);
bar.show(&app, turn, plan);                   // from any thread
```

The caller only ever hands over a finished plan, so it cannot hold a lock across a menu call
(the catalog's `main-thread-only-dispatches`).

## Adding a module

[extracting.md](extracting.md). A module without a Tauri type goes to `burrow-core` (tokio is allowed there, ADR 0005); whatever differs per app
comes in as an argument, a generic parameter or a trait (ADR 0007).
