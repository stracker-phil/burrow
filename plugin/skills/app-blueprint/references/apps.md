# The family

The owner's Tauri apps, all under `~/Coding/Personal/`. Read them for reference code; never write
to an app other than the one the current task is about. Before copying from one, check that the file still
exists (paths drift).

| App | Path | Job | Reference for |
|---|---|---|---|
| Taskboard | `taskboard/` | Local-first Jira client: SQLite mirror, ClickUp-style UI | **The newest decisions and process**: scripts, ship-step, demo seed with a loopback fake service, menus, palette, motion, tooltips, settings window, status bar, CSP/navigation guard, network gateway, rusqlite, the page key handler (overlays), `sanitize_log_text`, quarantined downloads |
| Daybook | `daybook/` | Menu-bar companion for the day and an Obsidian vault | The Rust command bus (`docs/commands.md`), several windows on a native layer, menu-bar/tray app, global shortcuts, local HTTP API, action log, JSON stores with repair, sibling integration through CLIs, smoke/overlay scripts |
| TimeTracker | `timetracker/` | Activity capture and timesheets | SQLite through sqlx with migrations, undo as ops with inverses, the two seeds and `dev seed`, performance tests, no-network tests, socket `watch`, MCP server, outside writes as suggestions, date/locale formatting in Rust, `begin_write` and 0600 database files, `invalidate` that loses no change event, `useDocumentVisible` |
| DataBee | `databee/` | MySQL/MariaDB client | Optional features as inline plugins, ports with fakes (`Database`, `SecretStore`), the `Secret` type, plans applied by id, health decorator, read-only MCP server, addressable views, read-only store opens for side processes, `fromOutside` confirmations, save paths from the native panel |
| Launcher | `project-launcher/` | Menu-bar launcher for coding projects | Settings search over every row (drift-tested index, accent wash on the found row), Settings → Shortcuts (Reassign sheet, Reset only off the default), project details in each project's own file, the `System` port with a debug `Recorder`, the subprocess helper and shell quoting (`run/system.rs`, `run/shell.rs`), the atomic writer with a random temp name, the `Finally` drop guard |
| Hamster | `hamster/` | Private finance records: bank statements, tax documents, subscriptions | One SQLite file through rusqlite with an append-only journal, profiles in folders (index rebuilt when lost), the two file writers (private and owner's folder), undo under one lock, `useOneAtATime`, a native PDF view |
| Claude Manager | `claude-manager/` | Shows and edits what Claude Code loads into a session | Reading folders the owner did not write (regular files, size caps, the trust check before running a tool), file watching, plans applied by id on files, menu refresh on the main thread, a status bar |

New apps start from Taskboard's files (the templates here are copies of them) and borrow from the others
where the catalog's Reference says so. Each app's last whole-app review is `review-<app>.md` beside the
app folders (not in any repository); its Open table lists what that app still owes.

## Signature hues

Each app's sidebar is tinted with its own hue (`app-identity`), close to its Dock icon. A new app takes one
no sibling uses (left: green, mint, cyan, indigo, pink).

| App | Hue |
|---|---|
| Taskboard | blue |
| Daybook | purple |
| TimeTracker | orange |
| DataBee | yellow |
| Launcher | teal |
| Hamster | brown |
| Claude Manager | red |

## Shared identity conventions

| Thing | Release | Debug |
|---|---|---|
| Product name | `<App>` | `<App> (Debug)` |
| Bundle identifier | `com.philippstracker.<app>` | `com.philippstracker.<app>.debug` |
| Binary and CLI | `<app>` | same binary, called by path |
| URL scheme | `<app>://` | `<app>-debug://` |
| Config dir | `~/Library/Application Support/<identifier>/` | its own |
| Socket, lock | `<app>.sock`, `<app>.lock` in the config dir | its own |
| Installed | `~/Applications/<App>.app`, `~/.local/bin/<app>` | never |
| Env prefix | `<APP>_` (`_SIGN_IDENTITY`, `_WINDOW_FRAME`, `_BACKGROUND`, `_DEV_TERMINAL`, `_REAL_<SOURCE>`) | |
| Dev store | — | `window.<app>` (`VITE_DEV_HOOKS=1`) |
| License | MIT | |

## ADR numbering

Each app numbers its own ADRs from 0001; the same decision has different numbers in different apps. An ADR
that inherits a family decision names the slug under Status, which is how a record is found. New apps write their founding ADRs in the order of `decisions.md` sections 1–9,
so their low numbers read like the catalog.
