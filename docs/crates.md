# Crates reference

What `burrow-core` and `burrow-tauri` make `pub`, by module. For an agent in an app: an app keeps its own
module path as a re-export (`pub use burrow_core::lock::*;` in `src/lock.rs`), so its call sites stay as they
are, and deletes its copy and that copy's tests.

Shared modules never see an app's error type. One that can fail returns its own error (`SaveError`), and the
app converts it once (`impl From<SaveError> for AppError`), in its own words and language.

## `burrow-core` (no Tauri)

| Module | Items | Use |
|---|---|---|
| `lock` | `MutexExt::lock_unpoisoned`, `RwLockExt::{read_unpoisoned, write_unpoisoned}`, `CondvarExt::{wait_unpoisoned, wait_while_unpoisoned}` | Lock access that survives a poisoned lock; for values updated in a single call. The `Condvar` waits for one flight per target (wait while a scan runs) |
| `error` | `ErrorClass`, `Classified`, `from_burrow_errors!(AppError, map; SaveError, BusError, KeyError, …)` | Each Burrow error says its class (`Io`, `InvalidInput`, `NotFound`, `Unavailable`, `Internal`); the app writes one `fn(ErrorClass, String) -> AppError` and the macro writes a `From` impl per listed error (`AutostartError`, `LaunchError`, `RunError` and `SecretError` too). A blanket impl would collide with the app's other `From` impls |
| `fs` | `create_private_dir(dir)` | Creates a folder 0700 and tightens an existing one (config dir, log dir) |
| | `write_atomic(path, bytes, mode)` | A new, randomly named temp file beside `path`, fsync, rename, then the folder is synced so the new name survives a power cut; never writes through a planted link |
| | `write_atomic_keeping_mode(path, bytes, new_file_mode)` | The same for a file in a folder the owner picked: the new file keeps the permission bits of the one it replaces; a new file gets `new_file_mode`. A link at `path` is replaced, never followed; to write through a link the owner placed (a dotfile), pass `fs::canonicalize(path)` |
| `json_file` | `JsonFile::{new, read_only, path, load, save}` | A private JSON document: a missing file loads `T::default()`, a broken one is moved aside to `<name>.<UTC stamp>.corrupt`, `save` writes 0600 atomically in a 0700 folder |
| | `SaveError::{Unreadable(path), ReadOnly(path), Io(error)}`, `SaveError::kind()` | `Unreadable`: the broken file could not be moved aside, so it is not overwritten. `ReadOnly`: a save through `JsonFile::read_only`, which also never moves a file aside. `kind()` is the form for a log line, without the path. Burrow's own log lines name a file by its name only |
| | `load_existing()`, `load_reported()`, `keep_copy()` | `load_existing` is `None` for a missing or broken file, so a caller can tell "nothing there" from defaults. `load_reported` also says what happened: `Loaded::{Read, Missing, MovedAside { to }, Broken}`, so the app can tell the owner a broken file was moved aside. `keep_copy` puts the file's bytes beside it as `<name>.<UTC stamp>.dropped` (0600) before a repair that loses data is saved |
| `json_store` | `JsonStore::{open, open_with(path, repair)}` | A `JsonFile` with its value in memory, for the app's own process; `repair` shapes the loaded value. Clones share the value |
| | `JsonStore::open_reported(path, repair)` → `(JsonStore, Loaded)` | `open_with` that also says how the file loaded, so the app can tell the owner which copy a broken file it set up was moved to |
| | `JsonStore::open_read_only(path, repair)` | For a second process (CLI, MCP server, helper): never moves a file aside or writes; a changing update fails with `SaveError::ReadOnly` |
| | `JsonStore::open_repairing(path, repair)`, `open_keeping_dropped(path, repair)` | `repair` gets the raw JSON and builds the value, so one bad field does not move the whole file aside. With `open_keeping_dropped` it also says whether it lost data: then a `.dropped` copy is kept and the repaired value is saved at once |
| | `JsonStore::in_memory(value)` | A store without a file, for an app's tests and `Default` |
| | `JsonStore::save()` | Writes the value as it is, also when an update would see no change (`update` skips an unchanged value): for a file whose stored form differs from what the value writes, such as a legacy field read once and skipped on save. A read-only store refuses |
| | `read(f)`, `update(f)`, `update_async(f)` | `update` is the one way to change the value: `f` changes a copy, the copy is saved, then swapped in, so a failed save or a panic keeps the old value; an unchanged value is not written. `update_async` saves on tokio's blocking pool, for async commands |
| | `try_update(f)` | For an `f` that can refuse: on `Err` nothing is saved and the value stays as it was, even if `f` changed its copy first. `update` saves whatever `f` changed, whatever it returns. When `f` only uses `?` and the caller's `?` converts again, Rust cannot infer `E`: name it, `store.try_update::<_, AppError>(…)` |
| `bus` | `CommandBus<H, E, T>::new(report)` | The app's commands by id, without a Tauri type: `H` is the host handlers act on (an `AppHandle`, a test double), `E` the app's error (`From<BusError>`), `T` the title type (`&'static str`, or a translated text so a missing translation does not compile). `report` gets every failure of `run` |
| | `Spec::new(id, title)` or `Command::new(id, title)` → `.help`, `.hidden`, `.quits`, `.enabled_when`, `.checked_when`, `.run` / `.run_now` | One command. `.family(arg)` makes it a prefix family (`app:settings:<page>`) whose handler and checks get the argument (`.enabled_for`, `.checked_for`, `.choices`, `.argument_from_words`). `Spec::new` leaves the error type to the bus the command is added to; `Command::new` needs it named (`Command<AppHandle, AppError>` as an alias) |
| | `add`, `add_family`, `knows`, `info`, `family`, `state`, `is_enabled`, `is_checked`, `list(host)` | Registration and lookup; an exact id goes before a family, the longest prefix wins. `list` gives every command with its state now, for the palette; `infos()` every id (a family's prefix) with its `Info`, without a host, for a CLI listing or a catalog test |
| | `start(host, id)`, `run_or_err`, `run` | `start` refuses an unknown id or a disabled command with `E::from(BusError::Unknown \| Disabled)` before any work runs; `run` reports instead of returning |
| | `available(host)`, `CommandStatus` | The bus as "does it exist, is it enabled, is it checked", which the menu plan reads |
| | `Command::with(meta)`, `Info::meta::<M>()` | A value of the app's own type on a command (its scope, its default key, whether it writes), read back through `info(id)` |
| | `guard(f)`, `Guard::{Run, Handled}` | One check before every command starts, after the bus's own: let it run, do something else instead (`Handled`, the run counts as done), or refuse with the app's error. For a precondition many commands share; greying an item stays `enabled_when` |
| `instance` | `forward_or_lock(config_dir, lock_name, socket, message, timeouts)` | The first thing a launch does: hand `message` to the running instance (`Launch::Forwarded`) or become it (`Launch::Owner(lock)`). A lock error is `LaunchError::Lock`: a launch never goes on unlocked. While another process holds the lock but does not answer yet, it waits up to `timeouts.startup` |
| | `lock(config_dir, lock_name)`, `InstanceLock` | The instance lock alone; `None` while another process holds it. Dropping the value releases it |
| `ipc` | `bind(socket, &lock)`, `serve(listener, handler, read_timeout)` | The owner's Unix socket: 0600 in a 0700 folder, a stale file replaced only with the lock, at most `MAX_CONNECTIONS` (32) at once, the peer's uid checked, one line of at most `MAX_MESSAGE_BYTES` (64 KiB) read within `read_timeout` |
| | `Handler` | The app's side: its `Message`, `Result` and `Error` types, `handle(message)`, `kind(message)` for the log, `malformed()` for a line it cannot read, and `keep_open(message)` to take a connection over after the reply (a `watch` stream) |
| | `try_forward(socket, message, timeout)`, `request(…)`, `open_request(…)` | The second process: a one-way message (`Forward::{Delivered, NoInstance, Rejected}`), a request with its `Result<R, E>` reply (`None` when nothing listens), and a request that keeps the connection for stream lines (`OpenReply`: the reply and a reader). `is_unusable_reply(&error)` tells an answer that is no reply (an older instance) from a socket error, so the app can say it in its own words |
| `keys` | `Chord::parse(binding)`, `.binding()`, `.accelerator()`, `.key()`, `.is_function_key()`, the modifier flags | One key with its modifiers, read from the stored form (`Mod+Shift+K`) or a Tauri accelerator in any case and order (`opt` and `option` are Alt); for an app's own rules about which keys a command may take |
| | `normalize(binding)`, `effective_binding(command, default, overrides)`, `KeyOverrides` | The stored normal form; the binding a command has now; the owner's bindings by command id (`None` is "no key"), the map the menu plan takes |
| | `Chord::label()`, `binding_label(binding)` | What macOS shows for the key (`⇧⌘K`, `⌥↩`), the same text as `chordLabel` in `@burrow/ui`; empty for an unreadable binding. For status lines, the CLI and menu titles |
| `keybindings` | `KeybindingsStore::open(path, renamed)` | The owner's bindings in a JSON file, read tolerantly: other spellings are normalised, an unreadable entry is dropped, ids in `renamed` move to their new name. Clones share the value |
| | `KeybindingsStore::open_known(path, renamed, knows)`, `retain_known(overrides, knows)`, `KeyDefaults::knows(command)` | Also drops bindings of commands the app no longer has (`knows` is the app's check, such as `\|id\| bus.knows(id)`); the file changes with the next `apply` |
| | `apply(&edit, &defaults)`, `apply_async(…)` | One change as one update and one save; `true` when something changed |
| | `KeyEdit::{set, clear, reset, reset_all, replace}`, `.taking_from(holders)`, `.apply_to(map, defaults)` | The change: a key equal to the default of a command `defaults` knows removes the override (an unknown command keeps every override, `null` included, so an app that keeps its defaults elsewhere can pass an empty table); `taking_from` leaves the named holders without that key in the same step (Reassign); `apply_to` applies the same rules to a map kept elsewhere |
| | `overrides()`, `effective(command, defaults)`, `holders(command, binding, defaults)` | Reads; `holders` names the other commands that hold a key, for "already used by" |
| | `KeybindingsStore::in_memory(overrides)` | A store that never touches the disk, for an app's tests |
| | `KeyDefaults::new(table)`, `.with(table)`, `KeyError::{NoCommand, InvalidBinding, Save}`, `repaired(overrides, renamed)` | The app's default table (`with` adds more, such as the defaults of page commands the UI defines); the store's error for the app to convert; the tolerant read as a function |
| `log_dir` | `prepare(dir, file_names)` | Makes the log folder 0700 and its log files 0600, creating the named ones without following a planted link |
| `log_file` | `RotatingLog::open(dir, name, max_bytes, keep)` | `<name>.log` for a logger (`Write`): 0600, and rotated between records once it reaches `max_bytes` to `<name>.1.log` … `<name>.<keep>.log`, the new file 0600 too |
| `log_text` | `sanitize_log_text(text)` | Bounds outside text to 4096 bytes and escapes line breaks before it is logged |
| `lenient` | `lenient`, `lenient_or(d, fallback)`, `lenient_list` | `#[serde(deserialize_with = …)]` helpers: an unreadable field loads its default or the fallback, an unreadable list entry is left out, and the rest of the file loads. The dropped value is logged by its error, never by its content |
| `pending` | `PendingReplies<T>::{new, ask(timeout, send), answer(id, reply)}`, `NoReply::{NotSent, Dropped, TimedOut}` | Requests sent elsewhere (to the page, to a helper) under a fresh id, each awaiting the reply with that id. Registered before `send` runs; a late reply finds no one waiting |
| `launch` | `LaunchQueue<T>::{new, send(message, deliver), listen(deliver), hold, is_listening, take_held}` | What a launch asks of the page (files, links, CLI messages), held until the page says it listens, then delivered in the order sent; later messages go straight through. `deliver` is the app's closure (an emit), so the queue knows no window. The app calls `hold` from `on_page_load` when its main window's page starts loading, so a reload holds again until `useLaunchEvents` asks. `take_held` hands the held messages to a page that asks for them (a command it calls once loaded) instead of listening |
| `process` | `Run::program(path)` or `Run::login_shell(command)` → `.args` (any `OsStr`), `.cwd`, `.env` and `.env_remove` (any `OsStr`, so names and values need not be UTF-8), `.env_clear`, `.timeout` (10 s), `.max_output` (4 MB each), `.stdin(bytes)` → `.run()`; `Output { success, code, stdout, stderr, combined }`, `RunError::{Spawn, Wait, TimedOut}` (`TimedOut.output`: what it printed until stopped) | Another program with Homebrew's and the system's folders ahead of `PATH` (an app from Finder has a bare one), stdin closed unless `.stdin` gives bytes (written by a thread, then closed), in its own process group; `combined` is both pipes in the order they arrived: a timeout sends `SIGTERM` to the group, `SIGKILL` after 2 s, so what it started stops too. Output is read past the cap so the program never blocks; a background process it leaves holding the pipe does not hold up the result. A login shell (`zsh -l -c`) brings the user's own `PATH`. `env_clear` leaves only that `PATH` and what `.env` sets |
| | `Run::start()` → `Running`: `.take_stdout()`, `.finish(grace)` → `Output` | A program that runs until it ends or is stopped, such as one that streams lines: no timeout, the caller reads stdout, stderr is kept up to `max_output`. `finish` waits up to `grace`, then stops the process group; dropping `Running` stops it too |
| | `path_with_tools()`, `user_tool_folders()`, `find_tool(folders, name)`, `is_executable(path)` | The `PATH` a run gets; `~/.local/bin` and Homebrew's folders, where the family's CLIs live; the first executable regular file of that name |
| `secrets` | `Secret::{new, expose}`, `SecretStore` (`get`, `set`, `remove`), `SecretError::{NotText, Keychain}`, `serialize_exposed`, `serialize_exposed_option` | A secret never shows in `Debug` (`Secret(…)`) and is wiped when dropped; no command returns one to the page. Removing a missing account succeeds. `Secret` deserializes from a string but has no `Serialize`: the one field that must carry the value (a message to the running app) names `#[serde(serialize_with = "burrow_core::secrets::serialize_exposed")]` (`serialize_exposed_option` for an `Option<Secret>`) |
| | `Keychain::new(service)`, `Remembered::new(inner)` + `forget()`, `MemorySecrets::{default, with(account, value)}` | Generic passwords in the login Keychain under the app's service name, one per build (`Taskboard` and `Taskboard Debug`); a store that keeps what `inner` answered so a request doesn't ask the Keychain again (a failed read is not kept, `forget` after the user edits the item outside the app); an in-memory store for tests and previews |
| `status` | `StatusGroup::new(title, rows)`, `StatusRow::{new(label, value, tone), path(label, path, home)}` → `.describing(text)`, `.offering(command, label)`, `.copying(text)`, `.anchored(id)` (its id in the page's search index); `StatusTone::{Ok, Warning, Error, Info}` | A Settings → Status page as data in the shape `DiagnosticsGroups` draws (camelCase, unset fields left out); the app writes the titles, labels and descriptions and turns a row's `command` into a button. With the feature `ts` the three types implement `ts_rs::TS` (ts-rs 12) as `import("@burrow/ui").StatusGroup`, `StatusRow` and `StatusTone`, the declarations `@burrow/ui` exports, so the app's generated types name them and no file of Burrow's is written. A path row shows `~/…` and copies the full path |
| | `CliLink::of(link, binary)` → `Installed`, `Missing`, `Elsewhere(target)`; `.tone()` | Where the command-line tool's link leads, compared with this app's binary: a link to an older copy is an error, no link a warning |
| `task` | `restart_on_panic(name, delay, task)` | A background loop that starts again `delay` after a panic, each run a Tokio task of its own; a run that returns ends it. Awaited inside the app's spawned task, after one-time setup (TimeTracker closes stale spans first); `burrow-tauri`'s `task::supervise` spawns it |
| `paths` | `tilde(path, home)` | A path under the home folder as `~/…`, for Status pages and messages |
| `no_network` | `NETWORK_CRATES`, `declared_network_dependencies(manifest_text)`, `resolved_network_crates(manifest_path)`, the `_with(…, extra)` forms, `dependency_names(manifest_text)` | The check behind an app's network decision, client and server crates; `extra` adds the app's own names; see below |
| `watch` (feature `watch`) | `FolderWatch::start(roots, accept, on_change)`, `WatchRoot::{tree(folder), folder(folder)}`, `batches(rx, quiet, max_wait, on_batch)`, `QUIET`, `MAX_WAIT` | Folders watched for changed files (notify 8, FSEvents): `on_change` gets the paths `accept` lets through, sorted and each once, after 300 ms without a change or 2 s after the first, on a thread of its own; dropping the watch stops it. A failed event is logged. `batches` is the batching alone, for a channel the app fills itself |
| `test_util` (feature `test-util`) | `temp_config_dir()` | A private temp folder standing in for the config dir, in tests |
| (feature `ts`) | | `ts_rs::TS` on the types that cross IPC: `status`'s, and in `burrow-tauri` (its own `ts` feature, which turns on this one) `MenuShortcut`. Each names its `@burrow/ui` declaration (`import("@burrow/ui").MenuShortcut`) and declares no dependency, so exporting an app's types writes no file of Burrow's. Needs the app's ts-rs to be 12 |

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
| `log` | `private_log_dir()`, `log_plugin()`, `init_logging(level)` | Three plugins, registered in this order: the log folder made private before the log file opens, the log plugin with the family's settings (stdout and `<app name>.log` through `RotatingLog`, 5 MB, three older files kept), the level the app chose |
| | `after_logging(open)` | A plugin registered after those three whose setup runs `open(&AppHandle)`: state that can log while it opens (a store moving a broken file aside) opens there, since nothing logs before the builder's plugins set up. An error stops the launch |
| | `log_builder()` | The same settings unbuilt, for an app that adds a target or a module level |
| | `log_builder_routing(log_target, file_name)` | `log_builder` with the records of one log target in `<file_name>.log` only, private and rotated like the app's file, and neither on stdout nor in `<app name>.log` (an app's record of what it sent elsewhere) |
| `menu` | `MenuSpec::new(title, entries)`, `MenuSpec::grouped(title, groups)`, `Item::new(label, command).key(binding).check()`, `Item::key_of(lender)`, `Native::*`, `Entry` | The menu bar as a table the app builds in a function: items name command ids; `key_of` shows and carries another command's key (the owner's included) on an item that stands in for it while it is off, and is offered for no key of its own; `Native` holds the macOS items (`Native::Hide.with_text(…)` for a translated label) |
| | `Submenu::new(id, title, entries).empty(text)`, `Entry::placeholder(text)`, `Item::checked(on)`, `Item::no_key()` | A submenu, also one whose entries follow the app's data (Open Recent): left out while empty unless `.empty("No Recent Items")` gives it a greyed line. `checked(on)` is a check item whose state comes from data, not the bus. `no_key()` is an item the owner cannot bind (Quit, the entries of a list) |
| | `plan(menus, commands, overrides)` → `Plan` | Pure: leaves out items of unknown commands and the separators and menus that leaves empty, and gives each item its state from the bus and its accelerator from the owner's bindings (`KeyOverrides`). `Plan::items()` feeds the palette |
| | `plan_with(…, PlanOptions { keys_paused })` | The plan while Settings records a shortcut: no item carries an accelerator and the macOS items, which always carry theirs, are left out, so every key reaches the page. The items macOS adds on its own (AutoFill, Start Dictation, Emoji & Symbols, Enter Full Screen) keep their fn keys, which no ⌘ key shares |
| | `PlannedItem::{key, default_key, key_hint, text()}` | The command's key now and the item's own, in the stored form. The owner's binding always wins; one the menu cannot carry (`Y`) gives no accelerator and shows after the label instead, `Copy Value (Y)`, since the page still handles it |
| | `Plan::update_from(shown)` → `Update::{InPlace(changes), Refill { states, submenus }, Rebuild}` | What it takes to get from the shown bar to this plan: per-item enabled, checked and text changes (`ItemChange { command, enabled, checked, text }`, a label that ticks changes in place); the new entries of submenus whose lists changed, replaced inside the submenu; or a rebuild when a menu's own items or keys differ |
| | `Plan::shortcuts()` → `MenuShortcut { menu, label, command, default_key, key }` | Every item the owner can bind, in menu order, items of disabled commands included: the rows of Settings → Shortcuts. Serializes in camelCase, the shape of `MenuShortcut` in `@burrow/ui` (`menuShortcutGroups`); derives `ts_rs::TS` with the feature `ts` |
| | `Plan::check_key(command, binding)` → `Ok(stored form)` or `KeyRefusal::{Unreadable, TakesNoKey, NotOnMenu(stored form), Reserved(Native)}` | Whether a recorded key can go on the command's menu item. `Reserved`: macOS's own item in the table holds it (`Plan.reserved`, kept while the keys rest; `Native::key()`, `Native::name()`), for any command, with an item or not. `NotOnMenu` carries the key, so an app may store it anyway and let the page handle it, or refuse it |

| | `MenuBar::{new, tray(id), begin, show(app, turn, plan), clicked(app, id)}` | `new` keeps the menu bar, `tray(id)` (feature `tray`) the menu of the tray icon the app built with that id; one `MenuBar` per menu. The only code that calls Tauri's menu API, always on the main thread and never under a lock. `begin` before the state is read orders concurrent refreshes; `show` updates in place, refills submenus or rebuilds; `clicked` undoes macOS's own toggle of a check item |
| | `MenuBar::pause_keys(paused)`, `keys_paused()` | The switch behind the page's "recording a shortcut" call; `true` when it changed, and the app then plans with `keys_paused` and shows the plan |
| | `accelerator(binding)`, `menu_accelerator(binding)`, `effective_binding(command, default, overrides)` | A stored binding as Tauri accelerator text; a menu item gets one only for ⌘ or ⌃ combinations and function keys |
| `settings_window` | `SettingsWindow::new(label, title, path, open_event).sized(size, min)` | The Settings window: `open(app, page)` builds it on first use at `<path>?page=<id>` and on a later ask emits `open_event` with the page to the window that exists; `prepare(app, page)` does the same without showing it, for an app that places the window first (on the screen with the pointer) and shows it itself; `close_requested(app, label)` hides it instead of closing; `hide(app)`. Bringing it forward and the Dock icon stay the app's |
| `window` | `MainWindow::new(dev_prefix)` → `show(app)`, `show_in_background(app)`, `visible(app)`, `hide(app)`, `run_page_command(app, id)` | The main window (label `main`): shown and brought to the front (not while `<PREFIX>_BACKGROUND=1` in a debug build), shown behind the front app with `window_opened` to the page when it was hidden, and asked to run a page command (`page_command` with the id). Hidden instead of closed: the app's `CloseRequested` calls `hide` and prevents the close; `RunEvent::Reopen` calls `show` |
| | `hide(app, label)`, `focused_window(app)`, `focused_label(app)`, `close_focused(app)`, `reload_focused(app)` (debug builds), `WINDOW_OPENED_EVENT`, `PAGE_COMMAND_EVENT` | ⌘W hides the window in front; the event names the page listens to |
| `panel` (feature `panel`) | `Panel::new(ns_window)` (unsafe) → `make(class, Keyboard::{Takes, Never})`, `place(Spaces::{Active, All}, Level::{Floating, Status, PopUpMenu})`, `show(Keyboard)`, `hide()`, `set_alpha(a)`, `is_key()`, `invalidate_shadow()` | A window as a non-activating `NSPanel`, like Spotlight: it takes the keys without activating the app (`Takes`), or never takes them (`Never`, a rail whose clicks leave the app in front its focus). `make` swaps the window's class for `class` (named after the app, `c"TasksPanel"`; one name per `Keyboard`) and is false, changing nothing, when the window's class lacks tao's layout: the app logs that it stays a plain window. Main thread only, on `WebviewWindow::ns_window()`; `hide` makes it invisible before ordering it out |
| `autostart` | `plugin(args)`, `plugin_with_debug_agent(args, debug_name)`, `is_on(app)`, `set(app, on)`, `AutostartError` | Launch at login through a LaunchAgent, which is the truth the setting mirrors; `args` is what a login launch gets (`--hidden`). With `plugin`, release builds only: in a debug build it does nothing, `is_on` is false and `set` fails with `DebugBuild`. `plugin_with_debug_agent` gives the debug build a LaunchAgent of its own under `debug_name` (`Taskboard Debug`), so the installed app's is never touched. `AutostartError` is `Classified` |
| `task` | `supervise(name, task)` | `restart_on_panic` with a one-second delay, spawned on Tauri's async runtime: the call for a loop with no setup before it |
| `dev` (debug builds) | `window_frame(prefix)`, `parse_frame(raw)`, `place(window, frame)`, `background(prefix)`, `flag(prefix, name)`, `var(prefix, name)`, `eval(app, main_label, js)`, `eval_target(js, main_label)` | What the dev scripts drive: `<PREFIX>_WINDOW_FRAME=x,y,w,h` places the window, `<PREFIX>_BACKGROUND` launches without taking focus, `eval` runs JS in the main window or in the one named by a first line `@label` |
| `dev::webkit` (debug builds, feature `webkit`) | `snapshot(window, path)`, `eval_value(window, body)`, `keep_painting(window, prefix)`, `WebViewError::{Unreachable, Failed, TimedOut}` | Read through WebKit, so a covered, background or other-Space window works and the owner keeps the focus: `snapshot` writes the window as a PNG with its traffic lights and rounded corners; `eval_value` runs `body` as an async function in the page and returns its JSON (`None` for `undefined`), `return getComputedStyle(el).height` included; both give up after ten seconds. `keep_painting`, with `<PREFIX>_BACKGROUND=1`, keeps a covered window's animations running so a snapshot isn't taken mid-fade |

### Refreshing the menu bar

```rust
let turn = bar.begin();                       // before reading any state
let menus = menus(&place);                    // the app's table, from its current state
let plan = burrow_tauri::menu::plan(&menus, &bus.available(&app), &overrides);
bar.show(&app, turn, plan);                   // from any thread
```

While Settings records a shortcut, the page calls a command of the app that runs `bar.pause_keys(true)` and
refreshes with `plan_with(…, PlanOptions { keys_paused: bar.keys_paused() })`; `ShortcutRecorder`'s
`onRecordingChange` is the page's side of it.

The caller only ever hands over a finished plan, so it cannot hold a lock across a menu call
(the catalog's `main-thread-only-dispatches`).

## Adding a module

[extracting.md](extracting.md). A module without a Tauri type goes to `burrow-core` (tokio is allowed there, ADR 0005); whatever differs per app
comes in as an argument, a generic parameter or a trait (ADR 0007).
