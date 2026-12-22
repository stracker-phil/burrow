# Family decision catalog

The decisions the owner's macOS apps share. This file is the single maintained source; the apps' ADRs
are copies adapted to each app. Burrow sessions change it and report afterwards (see `record.md`); every
change is listed in `log.md`.

Each entry has a stable **slug** (templates reference it as `{{adr:<slug>}}`), its **Decision**, the **Why**,
what was **Rejected**, **Options** where apps legitimately differ, and a **Reference**: Burrow's export where
Burrow ships the code (used by tag, never copied), else the app and the symbol to copy from, with a path only
where no symbol names the place. An option names the apps that took it. The
catalog does not track each app's ADR numbers: an app's ADR names the slug it inherits under Status, so
`grep -rl '<slug>' docs/adr` in the app finds its record. App abbreviations: TB Taskboard, DY Daybook, TT
TimeTracker, DB DataBee, LA Launcher, HA Hamster, CM Claude Manager (folders in `apps.md`).

The failure modes behind many entries (what went wrong in an app before the rule existed, the check that
finds it, the code to copy) are in `hardening.md`; entries point there as "Hardening §n".

Kinds: **Core** decisions every app takes as written. **Recommended** decisions are the default; an app may
deviate where its UI needs it, with an ADR that says why. **Choice** decisions require picking one of the listed
options and recording which. **Optional** capabilities are adopted only when the app needs them.

## Contents

1. Architecture: rust-owns-the-logic, ipc-in-api-files, errors-as-kinds, generated-ipc-types,
   panics-unwind, small-feature-modules, one-write-path, commands-in-rust, cli-asks-the-running-app,
   rust-formats-time-and-dates, sibling-apps-talk-through-the-cli, main-thread-only-dispatches,
   idle-means-idle
2. Data: storage, json-stores-repair-on-load, reads, undo
3. Security and network: network-policy, secrets-in-keychain, hardened-runtime, untrusted-content,
   links-navigate-and-prefill, logs-carry-no-content, usage-log, tools-run-through-one-helper
4. Build and release: signing, release-versions, test-doubles-behind-test-util
5. Debug build: debug-build-on-demo-data, debug-secrets-in-memory, debug-hooks
6. Look: native-look, color-palettes, app-identity, appearance, overlay-scrollbars, motion-and-stable-controls,
   tooltip-host
7. Interaction: menus-in-the-page, palette-runs-the-menus, menu-bar-updated-in-place, keyboard-first,
   settings-window
8. Windows and lifecycle: closing-keeps-running, status-bar, global-shortcuts-release-only, notifications-must-stay
9. Optional capabilities: mcp-server, outside-writes-are-suggestions, socket-watch, local-http-api,
   inline-plugins, native-window-layer, outbound-action-log
10. Process (no ADR; carried by `.claude/` and docs)

---

## 1. Architecture

### rust-owns-the-logic (Core)
- **Decision:** Every rule lives in Rust: storage, validation, settings sanitizing, ordering, filtering,
  grouping, date math, matching, the text the app shows. The page asks, renders and forwards intent. What
  the page needs on hover (which spans overlap the one under the pointer) comes computed with the data it
  renders, so a hover asks nothing over IPC and computes no rule in the page.
- **Why:** One copy of each rule, unit-tested without a DOM.
- **Rejected:** Splitting logic between Rust and the page; the rule ends up duplicated or untested.
- **Reference:** any feature folder in TB `src-tauri/src/`; `docs/architecture.md` → Design rules.

### ipc-in-api-files (Core)
- **Decision:** Only `src/api/index.ts` and `src/<module>/api.ts` import `@tauri-apps/*`; everything else
  imports the `api` object. UI tests mock exactly that (`createApiMock()`); `src/test/boundary.test.ts`
  fails on any other import.
- **Why:** One mockable, visible contract per module; a module can be removed as a folder.
- **Rejected:** `invoke`/`listen` scattered through components; one shared API file for all modules.
- **Reference:** TB `src/api/index.ts`, `src/test/apiMock.ts`, `src/test/boundary.test.ts`.

### errors-as-kinds (Core)
- **Decision:** Every command returns `Result<T, AppError>`; `AppError` (thiserror) serializes to a stable
  `{ kind, message, field? }` (`code`/`details` only where a backend needs them, e.g. a database). The UI
  branches on `kind` only; `toAppError` maps unknown kinds to `io`. The socket and `--json` carry the same
  shape.
- **Why:** Parsing English messages is fragile.
- **Reference:** TB `src-tauri/src/error.rs`, `toAppError` in `src/api/index.ts`.

### generated-ipc-types (Core)
- **Decision:** Every IPC type derives `ts_rs::TS` and exports camelCase to `src/api/types.gen.ts` (one
  file per module). `bun run types` regenerates; `bun run lint` fails when it differs from the committed
  file. `.cargo/config.toml` sets `TS_RS_EXPORT_DIR` and `TS_RS_LARGE_INT = "number"`. Hand-mirrored
  constants get a Rust test comparing them.
- **Why:** Hand-written mirrors drift.
- **Rejected:** Hand-written TS types; specta/tauri-specta; JSON Schema.
- **Reference:** templates `.cargo/config.toml`, `package.json` (`types`, `lint`).

### panics-unwind (Core)
- **Decision:** The release profile keeps `panic = "unwind"`, so a bug fails one command. Locks go through
  the poison-tolerant `MutexExt`/`RwLockExt` (`lock.rs`); stores change a copy and swap it in after the
  save; a reachable `unwrap()` becomes an `AppError`; long-running tasks are supervised and restarted. A busy flag
  or activity set before a step is cleared by a drop guard, never by a line after the step.
- **Why:** These apps run all day; one bug must not kill them.
- **Rejected:** `panic = "abort"` (the template default); manual `catch_unwind`.
- **Reference:** `burrow-core` `lock` (`MutexExt`, `RwLockExt`), template `Cargo.toml` `[profile.release]`; LA `devenv/mod.rs`
  `Finally`.

### small-feature-modules (Core)
- **Decision:** Folders by feature: `src-tauri/src/<feature>/` with pure logic, a thin `commands.rs` and its
  tests, and a matching `src/<feature>/`. The core never imports a feature; features register in an install
  list (`handlers.rs`, `src/modules.ts`). I/O at the edges, pure cores. A trait only when a second
  implementation exists today (fakes count); platform code (objc2) behind one module. Files over ~400 lines
  of production code are split in the same step, without asking. Dependencies point down and a pure helper
  exists once (Hardening §6).
- **Why:** The earlier apps stayed changeable exactly where this held.
- **Rejected:** Layering by type (all commands in one place); a trait per module.
- **Reference:** TB `src-tauri/src/handlers.rs`, `src/modules.ts`; DB `src/modules.ts` + registries.

### one-write-path (Core)
- **Decision:** Every change to the app's data goes through one write function of the data layer, which
  validates, saves and announces it as an event (and records the inverse where the app has undo). No other
  code writes the data. External files the owner also edits (e.g. notes) get a single writer with per-file
  serialization, a fresh read, temp + rename, and retry on change; the late conflict check, what a
  rewrite keeps, a failed step after the commit and what a delete forgets are in Hardening §2.
- **Why:** One place for validation, events and undo; no lost concurrent edits.
- **Reference:** TB `Db::write`; TT `recordings::ops`; DY `vault::writer` (`NoteWriter::edit_note`).

### commands-in-rust (Core)
- **Decision:** App-level actions are commands of one Rust bus: colon ids with prefix families
  (`task:new`, `app:settings:<page>`), title, help, enabled/checked checks and a handler; `CommandBus<H: Host>`
  is testable without Tauri. Menu bar, tray, shortcuts, palette, CLI and links run them by id. The page keeps
  a registry only for in-window keys (`page:<id>` → `page_command` event), rebindable in Settings →
  Shortcuts. Links run an allowlist of command ids that only navigate (`links-navigate-and-prefill`). Every
  registered Tauri command has a caller in an `api` file; a command without one is removed.
- **Why:** One place decides whether an action can run; surfaces can't drift; actions work with the window
  hidden.
- **Rejected:** A handler wired per surface; everything in the page; page logic moved into Rust.
- **Options:** A smaller *catalog* variant (ids, titles, keys, `Runs::Page`/`Runs::Rust`, no arguments) is
  fine for an app whose commands take no arguments (DB).
- **Reference:** `burrow-core` `bus` (`CommandBus`); `@burrow/ui` page commands (`registerPageCommands`,
  `installPageKeys`, `runPageCommand`); DY `docs/commands.md` for a full set of registrations.

### cli-asks-the-running-app (Core)
- **Decision:** The app binary is also the CLI. The first process binds `<app>.sock` (0600, peer-uid check)
  and holds `<app>.lock` in the config dir. A second process parses argv with clap, sends one JSON line,
  prints the reply (`--json` for machines) and exits. `show`, `focus` and bare launch start the app; other
  subcommands exit 2 with "isn't running". `status [--json]`, `quit`, `--hidden`; debug builds accept
  `eval`. Secrets in a handoff travel by request id, never in argv. The socket sits in the 0700 config dir,
  reads one line of at most 64 KiB with a read timeout, and a stale socket is replaced only under the
  instance lock. The client waits as long as the slowest request takes (minutes, not seconds), or gets an
  early "started". A second process (CLI, MCP, helper) opens the app's files read-only: it never repairs,
  migrates or moves a file aside (`json-stores-repair-on-load`), and a launch that cannot take the lock
  fails instead of going on as an unlocked owner.
- **Why:** One implementation of every action, with undo; no second writer racing the app.
- **Rejected:** A CLI that opens the data itself; `tauri-plugin-single-instance` (argv lands in logs).
- **Reference:** `burrow-core` `instance` (`forward_or_lock`), `ipc` (`bind`, `serve`, `request`); TB `cli/`,
  `remote/`; DB for the secret-safe handoff.

### rust-formats-time-and-dates (Recommended)
- **Decision:** Timestamps are stored as UTC milliseconds (`i64`) or UTC text with ms; date math (local days,
  weeks, DST) is Rust. Dates, durations and labels are formatted by the platform, never by the app's own code:
  Rust with the macOS region (`NSDateFormatter`) is the default; the page may use the built-in `Intl` (e.g.
  relative times like "5 min ago" that tick every minute). No date-formatting library (moment, date-fns,
  dayjs) and no hand-written formatting logic in the page.
- **Why:** The platform knows the region's rules; no dependency and no hand-kept locale code.
- **Rejected:** A JS date library; hand-rolled formatting; local wall-clock storage.
- **Reference:** TT `db/time.rs`, `calendar/locale.rs`, `calendar/titles.rs`.

### sibling-apps-talk-through-the-cli (Core)
- **Decision:** Apps of the family integrate only through each other's CLI (`--json`), `watch` stream or URL
  scheme, never by reading another app's files or database. The debug build talks to the sibling's debug
  counterpart (`<sibling>-debug://`, `<sibling>-debug` CLI or a stand-in script), never the owner's release
  app; debug builds send no mutating commands to a release sibling. What a sibling reads (the `--json` fields,
  their types, the arguments it passes) is a contract pinned by tests in the owning app: a new field is
  compatible; renaming, removing or retyping a field or changing an argument needs the owner's approval
  first and names what the sibling has to change.
- **Why:** The owning app keeps its validation and single writer; the CLI is the contract.
- **Reference:** DY `timetracker/client.rs`, `jira/taskboard.rs`, `docs/adapting.md` → External tools;
  LA `src-tauri/src/cli/tests.rs` (`list_json_keeps_the_fields_daybook_reads`).

### main-thread-only-dispatches (Core)
- **Decision:** A Tauri command that touches a file, a database, a subprocess, the network, the tray or a
  menu is `async` and does its blocking work on the blocking pool; a sync command only reads memory. Menu,
  tray, window and global-shortcut calls run on the main thread (`run_on_main_thread`), with their content
  built beforehand; no lock is held across such a call, and main-thread code takes no lock a worker holds
  across one. "Is it busy" and "mark busy" happen in one lock acquisition; a background result is stored
  only when the context it started in is still current.
- **Why:** In Tauri 2 sync commands run on the main thread, and menu and window calls from a worker wait
  for it. A worker holding the tray's lock while it waits, and a sync command wanting that lock, froze three
  apps for good; file reads on the main thread stalled the UI in three more.
- **Rejected:** A mutex around menu or shortcut work (the lock is exactly what deadlocks); sync commands
  "because the read is small".
- **Reference:** DY `tray.rs` (`refresh`, `show`), `shortcuts/mod.rs` (`apply`, `apply_now`); TB
  `menu/place.rs` `refresh`; `store/json_store.rs` `update_async`. Hardening §1.

### idle-means-idle (Recommended)
- **Decision:** A hidden window stops its polls, clocks and event reloads and catches up once when it is
  shown (one `useDocumentVisible` hook that every interval hook takes). No subprocess runs on a timer while
  its subject is closed: a cheap process or notification check comes first. Tokio intervals set
  `MissedTickBehavior::Delay`; a duration measured across sleep, lock or idle is cut there; every debounce
  has a maximum wait. `docs/architecture.md` lists every timer with its period and what stops it.
- **Why:** The apps run all day, mostly hidden; several polled, re-rendered and ran `osascript` for windows
  nobody saw, and burst after wake.
- **Rejected:** Polling regardless of visibility; an unbounded debounce.
- **Reference:** `@burrow/ui` `useDocumentVisible`; TT `useNow`, `useLiveReload` (hooks that take it); DY `src/lib/visible.ts`,
  the vault watcher's cap, the call check's tick behavior. Hardening §1.

## 2. Data

### storage (Choice)
- **Decision:** App data lives in `~/Library/Application Support/<identifier>/`, files 0600 in a 0700 dir.
  Pick the lightest store that fits:
- **Options:**
  - **JSON files only** (DY, LA, CM): settings and small state through `JsonStore`; no database until rows
    or queries demand one.
  - **SQLite through rusqlite** (TB, HA): bundled SQLite (FTS5), WAL, one writer + readers on blocking
    threads, numbered embedded migrations under `user_version`, a newer file refused. Split owner data from
    disposable caches into separate files (ATTACH) so a cache reset never deletes the owner's work.
    Pragmas are set per connection and per attached schema; the reader pool tries every reader before it
    waits.
  - **SQLite through sqlx** (TT): async pool, `sqlx::migrate!` over `src-tauri/migrations/`,
    `open_read_only` for side processes (MCP), `open_memory` for tests, one repository module per table;
    `[profile.dev.package.libsqlite3-sys] opt-level = 3`.
  Settings, keybindings and UI state stay JSON in every option (they load before any database).
  Both SQLite options: the database file and its `-wal` and `-shm` are 0600 themselves; every write
  transaction begins immediate (`begin_write`), plain `begin` is for reads; "the open row" has a partial
  index and per-write lookups read by key; the performance test measures today on a seeded large database
  (Hardening §3).
- **Reference:** DY `store/json_file.rs`; TB `src-tauri/src/db/` (`migrate.rs`); TT `src-tauri/src/db/mod.rs`.

### json-stores-repair-on-load (Core)
- **Decision:** JSON stores go through `JsonStore` over `JsonFile`: atomic writes (a temp file with a random
  name, opened with `create_new`, synced, renamed), 0600, a missing file loads defaults, unknown keys are
  ignored, an unparsable file is moved aside as `<name>.<timestamp>.corrupt`, and one that cannot be moved
  aside is never saved over (`SaveError::Unreadable`). Where the file holds something the owner set up (a
  folder, an account), the app says so at launch (`JsonFile::load_reported` → `Loaded::MovedAside`). Only the app's own process
  repairs or moves a file: a CLI, MCP server or helper opens with `open_read_only`, which does neither and refuses
  saves. A read-then-write goes through `update(closure)` inside the store's gate (`update_async` from commands); a save that changes
  nothing is skipped. An index of folders that is lost is rebuilt from the folders, never started empty. One
  typed camelCase `Settings` model, ts-rs generated, repaired on every load and save
  (DY `Settings::from_json`, TB `Settings::repaired`). Optional features keep their settings in `<config>/<feature>.json`.
- **Why:** Hand edits or old files never break the app; a bad module value can't quarantine core settings.
- **Rejected:** A fixed `<name>.tmp` (two writers share it, and a link planted under that name is followed);
  the repairing loader in a side process (an old MCP process renamed the running app's live file).
- **Reference:** `burrow-core` `json_file` (`JsonFile`), `fs::write_atomic`; `json_store` (`JsonStore`); DY `store/settings/`; DB `stage/settings.rs`, `JsonStore::open_read_only`; TT
  `Settings::peek`; LA `store/json_file.rs` `write_atomic`; HA `profiles::open`. Hardening §2.

### reads (Choice)
- **Options:**
  - **TanStack Query** (TB, TT, LA, HA, CM): page reads go through hooks in `src/queries/` (`staleTime:
    Infinity`, no retry, one `queryClient` per window); `useEvents.ts` maps Rust events to the query keys
    they invalidate. zustand keeps UI-only state and writes. Best when the page pulls a lot of data.
    The invalidation and error rules are in Hardening §5.
  - **Store + pushes** (DY, DB): zustand slices, `useApiResult` for one-shot pulls, `usePushed`
    for Rust-pushed state. Best when Rust pushes most data or already decides staleness. Loads go through
    one versioned loader (the latest request wins; one in flight, one queued); per-session state carries its
    session id and leaves with the session.
  Both: while the next results load the previous ones stay, and nothing acts on them until the read settled
  (Hardening §5).
- **Rejected:** Version counters with hand-written re-reads (TT's first approach).
- **Reference:** `@burrow/ui/query` (`createQueryClient`, `invalidate`, `catchUpOnShow`); TB `src/queries/` for
  the hooks; DY `src/lib/useApiResult.ts`, `usePushed.ts`, the coalescing `loadHub`.

### undo (Choice)
- **Options:**
  - **Ops with inverses** (TT, LA, HA): every write is an `Op` with a computed inverse, applied in one
    transaction; a bounded, non-persisted undo/redo stack in `AppState`; every write path (UI, CLI, MCP)
    goes through ops. The history lock is held from reading the entry to applying it; a restore drops
    references to rows deleted since, so a failed undo never blocks the stack.
  - **Plan, review, apply** (DB, CM): writes are planned in Rust with undo statements, held by id,
    shown for review, applied in one transaction. The webview applies by id only.
  - **No undo, "Change back to X"** (TB, DY): for writes to a remote service; the revert is a new write,
    labelled "Change back to …", never "Undo".
- **Reference:** TT `recordings::ops`, `db::tags::kept_on`; HA `Db::undo`; DB `db/plans.rs`.

## 3. Security and network

### network-policy (Choice)
- **Decision:** Local first and offline by default. The webview never reaches the network (CSP
  `connect-src ipc: http://ipc.localhost`); links open in the browser through `tauri-plugin-opener`. No
  telemetry, update check or crash reporting. `docs/adapting.md` → Network hosts lists every host and
  listener; a new one needs an ADR and a row there.
- **Options:**
  - **No network** (TT, LA, HA, CM): no HTTP client in the crate; unit tests scan `cargo tree` and `Cargo.toml` for
    reqwest/hyper/ureq/updater.
  - **Listed hosts** (TB, DY): one HTTP client module (reqwest + rustls): DY `net.rs` with a fixed
    `HOSTS` list; TB `jira/gateway/http.rs` with a host list built per connection at runtime and
    host helpers in `net.rs`. https only and no redirects in every client (an allowed host could otherwise
    forward a request with its headers anywhere); loopback http only under `cfg(test)`/debug. A clippy fence
    (`clippy.toml` `disallowed-types`) keeps reqwest inside that module.
    Remote APIs with broad tokens go through a typed gateway: a closed `Endpoint` enum, a guard table
    checked before the wire, no redirects, a size cap. An app that calls a remote API with a token
    lists every endpoint it uses with the token scope it needs in `docs/scopes.md`; a new endpoint adds its
    row in the same commit (TB `docs/scopes.md`).
  - **User-configured hosts only** (DB): the only traffic is to hosts the owner typed in; no HTTP
    client at all. Decide and record what a non-loopback host gets: TLS, a warning or a refusal.
  A file saved from the network into a folder the owner opens carries `com.apple.quarantine`.
- **Reference:** DY `src-tauri/src/net.rs`; TB `issues/download.rs`; TB `src-tauri/src/jira/gateway/`, `src-tauri/clippy.toml`;
  `burrow-core` `no_network` (the no-network tests).

### secrets-in-keychain (Core, when the app has secrets)
- **Decision:** Tokens and passwords live only in the Keychain behind a `SecretStore` trait (`Keychain` via
  `security-framework`, service = `APP_NAME`; `FakeSecrets`/`MemoryStore` for tests and debug). In memory
  they are a `Secret` type: no `Serialize`, `Debug` prints `***`, zeroized on drop, `expose()` only. No
  command returns a secret; logs redact auth headers. A secret lives as long as its use: a file that holds
  one for another program is removed at start by its path, a kept secret ends on a timer, and masking for
  display or export looks at values (URLs, arguments), not only at key names.
- **Why:** Secrets never reach a file, log, page or JSON reply.
- **Rejected:** The `keyring` crate; a token file; derived `Debug`/`Serialize` on secret-holding types.
- **Reference:** TB `src-tauri/src/secrets.rs`, `net::redact`; DB `connection.rs` `Secret`, `secrets/`.

### hardened-runtime (Core)
- **Decision:** `scripts/sign-app.sh` signs with `--options runtime`, plus `src-tauri/entitlements.plist`
  only for what the app needs (e.g. `com.apple.security.automation.apple-events` for AppleScript,
  calendars for EventKit). Strict CSP in `csp` and `devCsp`: `script-src 'self'; frame-src 'none'; object-src 'none';
  base-uri 'none'; form-action 'none'`, plus `style-src-elem 'self'` in `csp` only (Vite injects styles in dev), `img-src 'self' data:` plus
  any app scheme. A navigation-guard plugin on every webview (`window/navigation.rs`: `guard()`,
  `is_app_page`, tested) keeps it on app pages; links go through `open_url`.
- **Why:** The webview renders untrusted content and can call commands.
- **Rejected:** App Sandbox (breaks Accessibility, sockets and sibling CLIs); notarization; CSP alone.
- **Options:** Drop `style-src-elem 'self'` (keep `style-src 'unsafe-inline'`) only when a library injects
  `<style>` elements, e.g. CodeMirror (`@burrow/ui/markdown`; DY, DB, HA). A nonce does not help there: Tauri's
  page nonces are its own, so the editor's `cspNonce` is for pages outside Tauri. Under the hardened runtime a missing entitlement fails
  silently (AppleScript error -1743): test every AppleScript/EventKit path in the **release** build.
- **Reference:** `burrow-tauri` `navigation::guard`, template `tauri.conf.json`; TT `entitlements.plist`.

### untrusted-content (Core, when the app shows outside content)
- **Decision:** The webview never sends executable payloads: it references backend-held intents by id (a
  planned write, a command id). Outside HTML is rendered from structured data in Rust or sanitized with a
  DOMPurify allow-list; links only https, opened in the browser. Remote images are fetched by Rust only
  (type and magic checks, size cap, no credentials) and served as `data:` URLs or through an app URI
  scheme (`register_asynchronous_uri_scheme_protocol`, added to the CSP); never base64 blobs over IPC for
  large files. A name from data is escaped before it enters generated CSS; decoding in render is guarded.
  A folder the owner did not write (a cloned repository, a shared vault, a preset file) is outside content
  too, and a command takes the narrowest argument that does its job (Hardening §4).
- **Why:** Anyone who can edit the remote content writes into the app's webview.
- **Reference:** DB `db/plans.rs`, `save_paths.rs`, `TableFocus.tsx`; TB `src/lib/jiraHtml.ts`,
  `jira/gateway/avatar.rs`, `issues/inline_image.rs`; CM scan reads and the trust check before
  `claude mcp list`; DY `vault::commands::open_note`. Hardening §4.

### links-navigate-and-prefill (Core)
- **Decision:** A URL-scheme link, and anything else a web page, a mail or a note can start, only shows a
  window, opens a page or overlay, or fills a form the owner then confirms. It never writes, sends, deletes,
  pauses, stops, runs stored SQL or scripts, or quits. Where one entry point serves both (CLI `open`, MCP
  `open`, a link), a `fromOutside` flag travels to the command that decides, and that command answers
  `confirmation_required` for anything that is not read-only. MCP and other model-facing tools refuse
  commands marked `writes`. A link with an unknown action is logged by its kind only, never by its text
  (`logs-carry-no-content`).
- **Why:** Any page or message can carry a link; the owner's click on it is not consent to its content.
- **Rejected:** An allowlist that includes writing commands; a token in the link (it ends up in notes and
  histories).
- **Reference:** TB `links.rs` (`LINKABLE_COMMANDS`, `LINKABLE_FAMILIES`); DB `db_commands.rs`
  `confirm_writes_from_outside`, `bus/catalog.rs` `CommandDef.writes`; DY `deep_link.rs` `logged_action`.

### logs-carry-no-content (Core)
- **Decision:** Log lines carry kinds, ids, counts and lengths: never a title, a name, a path under the home
  folder, a URL, SQL text or a server's error body. A parser error is logged by class and position (serde's
  message quotes its input). Text that reaches the log from outside (the socket, a link, the page) passes one
  `sanitize_log_text`, which bounds and escapes it and nothing more. An `AppError` is logged by its kind; a
  server's message by kind and code. The log folder is private from the start. The logger starts in the
  setup of the three log plugins, so anything that can log at startup (the `AppState`, a store that moves a
  broken file aside) opens inside `burrow_tauri::log::after_logging(|app| …)`, registered after them, never
  before `tauri::Builder`, where its warnings reach no log.
- **Why:** Logs are files the owner shares when something breaks, and they outlive the data.
- **Reference:** `burrow-core` `log_text::sanitize_log_text`, `log_dir::prepare`; `burrow-tauri` `log`
  (`after_logging`); TB the
  gateway's parse errors; DB `error.rs`
  `AppError::log_summary` (kind and code); DY `NoteOp::kind`, `WriteError::kind`.

### usage-log (Core)
- **Decision:** Every app records how the owner uses it, so that after some weeks the logs of all apps can be
  read side by side. It appends one JSON line per event to `usage/usage-YYYY-MM.jsonl` in its private log
  folder: `{"v":1,"at":"<local time with offset>","app":"<app>","build":"<version>","event":"…",…}` with
  - `launch` and `quit` (`how`: dock, menu, cli, login), `window` (`name`, `action`: open, focus, close);
  - `view` (the page or route id shown, `settings/shortcuts`);
  - `command` (the command id and `via`: key, menu, palette, button, context, tray, cli, link, mcp,
    notification);
  - `overlay` (the kind of sheet or popover, menus included, opening or closing);
  - `error` (the kind of an error toast the owner saw).
  An event carries ids, kinds and counts (rows selected, items moved), never what the owner typed or what the
  app holds: no titles, names, paths, URLs or search text (`logs-carry-no-content`, `sanitize_log_text` for
  outside text). The writer sits where every action already passes, the Rust command bus
  (`commands-in-rust`) and the page's command runner, navigation and overlay registry, so a new command is
  recorded without code of its own. Recording cleans every text field to id characters and cuts a command
  family's argument (`issue:open:NW-1` is `issue:open`), so a call site cannot leak content; a command is
  recorded by the id the bus registered it under (`CommandBus::registered_id`, so `mode:<context>` is `mode`),
  an id the bus doesn't know not at all unless it is a page command the app names; a link or CLI request is
  recorded by its kind, or by the command it runs. Writes are buffered off the main thread; a
  failed write is dropped, never shown. Files older than 12 months go at launch. Settings → Privacy & Data
  has "Record usage" (on by default) and "Show Usage Log"; the debug build records into its own log folder.
  Every call is a no-op while no log is managed, so turning the log off for good is one line.
- **Why:** The owner reviews the logs for patterns: what is done when, what goes unused, where two apps could
  hand over to each other, what is missing. Interaction without content keeps the file harmless to share.
- **Rejected:** An analytics service (no network); a call in each component (misses commands, drifts); the
  diagnostic log (rotated, mixed with warnings, too short-lived).
- **Reference:** `burrow_core::usage` (`UsageLog`, `UsageEvent`), `burrow_tauri::usage`, `@burrow/ui`
  `setUsageRecorder`/`recordCommand`/`runVia`/`useRecordedView`/`useRecordedOverlays`; TB ADR 0078 for
  the recording points (`app.rs`, `window/`, the bus's `spawn`, `remote/`, `commands/index.ts`).

### tools-run-through-one-helper (Core, when the app runs other programs)
- **Decision:** Every subprocess goes through one helper: a timeout; SIGTERM, a grace period, then SIGKILL;
  a bounded wait for the output readers (a grandchild can hold the pipe open); an output cap whose result
  says when it was cut; bytes decoded once at the end. Values from data follow `--` or are refused when they
  start with `-`. A shell line quotes every interpolated word, names as well as values, and names are checked
  against their grammar. A tool that reads the folder's own config runs without a click only neutralized
  (`git -c core.fsmonitor=false`). One run per target at a time.
- **Why:** A hung child of a child held threads and a shared start lock; a project file's editor string and
  env names ran as shell; a playlist name starting with `-e` was compiled as script.
- **Rejected:** `Command::output()` at the call site; quoting values only.
- **Reference:** LA `run/system.rs` (`capture`, `finish_reading`, `wait_until`), `run/shell.rs` (`quote`,
  `open_with`), `stats/git.rs` (`--no-optional-locks -c core.fsmonitor=false -c core.hooksPath=/dev/null`,
  checked against a real hook); CM `connectors/run.rs`; DY `music/script.rs` `tell` (`--`).

## 4. Build and release

### signing (Core)
- **Decision:** `scripts/sign-app.sh` signs with `$<APP>_SIGN_IDENTITY`, else the first **valid** "Apple
  Development" identity picked **by SHA-1 hash** (an expired one with the same name makes the name
  ambiguous), else "<App> Local Signing" from `scripts/create-signing-cert.sh`, else ad hoc. Tauri builds
  with `signingIdentity: "-"`; install and launch re-sign. `create-signing-cert.sh` also runs
  `security set-key-partition-list` so codesign stops prompting. The running app quits before its files
  are re-signed.
- **Why:** The Team ID keeps privacy grants and Keychain "Always Allow" across rebuilds; a self-signed
  certificate is trusted per build hash only.
- **Rejected:** Local certificate only; ad hoc only; Developer ID + notarization (not needed for a personal
  tool); the data-protection Keychain (needs a provisioning profile).
- **Note:** The first build with a new identity resets privacy grants (Accessibility, Automation,
  Calendars); warn the owner.
- **Reference:** templates `scripts/sign-app.sh`, `scripts/create-signing-cert.sh`.

### release-versions (Core)
- **Decision:** `bun run release major|minor|patch|X.Y.Z` (`scripts/release.sh`) is the only way to release.
  It needs a clean tree, moves the version forward in `package.json`, `tauri.conf.json`, `Cargo.toml` and
  `Cargo.lock`, builds, installs (`scripts/install.sh`), commits "Release X.Y.Z", tags `vX.Y.Z` locally
  (never pushed) and runs `scripts/clean-build.sh`. A failed build restores the version files; a tagged
  version is never built again. Bump: minor for new features, visible behavior and changes that break
  existing use (CLI, links, stored data without migration, a removed feature); patch otherwise. Major only
  with the owner's explicit approval, asked before releasing (personal tools: breakage is not a major by
  itself). A Rust test keeps the three version strings equal. Semver from 1.0.0. `install.sh` links
  `~/Applications/<App>.app` and `~/.local/bin/<app>` (an unrelated `<app>` command stays unless `--replace-cli`) and restarts a
  running release app, never a debug one.
- **Why:** The installed version names one commit; installs are distinguishable.
- **Rejected:** A fixed version; build numbers or dates; commit-prefix bumps; a bump per commit; strict semver
  majors for breaking changes (signals breakage to consumers these personal tools don't have).
- **Reference:** templates `scripts/release.sh`, `install.sh`, `clean-build.sh`, `app-pids.sh`, `stop-app.sh`;
  TT/DB `lib.rs` `version_is_the_same_in_cargo_tauri_config_and_package_json`.

### test-doubles-behind-test-util (Core)
- **Decision:** Test doubles, fixtures and the demo seed compile under
  `cfg(any(test, feature = "test-util", debug_assertions))` in `src-tauri/src/test_support/`. The crate
  lists itself as a dev-dependency with `test-util`, so integration tests in `src-tauri/tests/` see them;
  release builds ship none.
- **Why:** Integration tests and the debug build need the doubles; release must not carry them.
- **Rejected:** Compiling them unconditionally; a separate crate.
- **Reference:** template `Cargo.toml` (`[features]`, `[dev-dependencies]`); TB `src-tauri/src/test_support/`.

## 5. Debug build

### debug-build-on-demo-data (Core)
- **Decision:** The debug build is a separate app: `<App> (Debug)`, `<identifier>.debug`, scheme
  `<app>-debug`, its own config dir, socket, lock, logs, Keychain service and privacy grants; it runs beside
  the release app and is never installed. `lib.rs` `IDENTIFIER`, `APP_NAME`, `LINK_SCHEME` are cfg consts
  tested against both Tauri configs. On first launch with an empty data folder it seeds made-up demo data
  (`test_support/demo/` or a showcase); `<app> dev seed --yes` starts over. Every outside source gets a fake
  or a stand-in by default (capture, calendar, remote services, sibling apps), with an explicit env switch
  (`<APP>_REAL_<SOURCE>=1`) for checking real-source code. No import of real data in debug builds. A
  stand-in hides the release path: what it replaces is covered by tests on the real port, and by one
  scripted check per release on a throwaway target.
- **Why:** The repo is public; screenshots, e2e runs and agents must only ever see made-up data.
- **Rejected:** One shared identity; a shared data folder plus a flag; seeding only by hand.
- **Options:** A remote service can be faked as a loopback server the real client talks to (TB:
  exercises the real sync path), or as a stand-in CLI script for sibling apps (DY).
- **Reference:** TB for the identity consts and their tests (`src-tauri/src/lib.rs`, `tauri.debug.conf.json`)
  and the loopback fake (`test_support/demo/`, `fake_jira/`); TT for the first-run seed, `dev seed` and the
  `_REAL_` switch (`test_support/showcase/`, `dev.rs` `seed_first_run`, `real_capture`).

### debug-secrets-in-memory (Core, when the app has secrets)
- **Decision:** Debug builds use an in-memory `SecretStore` seeded with a demo secret and never touch the
  Keychain; release uses the Keychain.
- **Why:** No Keychain prompt on every rebuild; no real token in a debug build.
- **Rejected:** A token file.
- **Reference:** TB `state.rs` `secret_store`; DB `secrets/mod.rs` `app_store()`.

### debug-hooks (Core)
- **Decision:** Debug-only hooks (`#[cfg(debug_assertions)]`, `dev.rs` or `dev/`): `<APP>_WINDOW_FRAME="x,y,w,h"`,
  `<APP>_BACKGROUND=1` (no focus), `eval` over the socket (`@<label>` targets a window), demo-source
  switches; the zustand store on `window.<app>` with `VITE_DEV_HOOKS=1`. Scripts drive the running debug
  app without focus: `scripts/dev/launch.sh` (next to the terminal, refuses a stale bundle), `js.sh`,
  `screenshot.sh [--overlay]` (debug window only, also on another Space), `e2e.sh` (fails on ≥1px drift of
  panel, toolbar, first row or a clicked control), `screenshot-looks.sh`, a README-screenshots script.
  Never AppleScript clicks or keystrokes; never `open` (steals focus).
- **Reference:** templates `scripts/dev/*`; TB `src-tauri/src/dev/`, `scripts/dev/e2e.sh`.

## 6. Look

### native-look (Core)
- **Decision:** The app looks like the Mac apps beside it: system font (SF Pro) at macOS text styles,
  tabular figures, SF Mono only for machine text, no bundled fonts; neutral greys, inset groups (10–12px
  radius, no border), overlay title bar where empty chrome drags the window, AppKit control metrics, the
  accent only on interactive things, the sheet's default button the only filled one. Details in `ux.md`.
- **Why:** It sits beside Calendar and System Settings; the earlier web look was a dead end.
- **Rejected:** Cards with borders, filled web buttons, chips, repeated toolbars.
- **Options:** A main window may follow an owner-approved mockup in pixels (TB, DY); Settings
  and behavior still follow the family language. A tool whose content is code may keep editor fonts and
  schemes (DB).
- **Reference:** TB `docs/ux.md`, `src/styles/base.css`.

### color-palettes (Core)
- **Decision:** Every color is a CSS custom property defined in `src/styles/palettes/`; palettes of a kind
  define the same tokens; everything else uses `var()`, `color-mix()` or relative OKLCH. Vitest scans fail
  on a stray literal, a missing token (`src/styles/colors.test.ts`) or low contrast (`src/styles/contrast.test.ts`: 4.5:1 body,
  3:1 meta and large text). Data colors are named hues (Apple system colors), never free hex. Shared
  stylesheets come from `@burrow/ui`: they hold no color and read its token contract, and class names are
  BEM with state as an attribute (`.btn--primary`, `.menu__item`, `aria-selected`).
- **Why:** A new look is a palette file, not a refactor; a missing dark value fails a test, not a user.
- **Reference:** `@burrow/ui` `PALETTE_TOKENS`, `contrastRatio`; TB `src/styles/palettes/`, `src/styles/colors.test.ts`,
  `contrast.test.ts`.

### app-identity (Core)
- **Decision:** Every app has one signature hue, a named Apple system hue no sibling uses (`apps.md` →
  Signature hues), defined once per palette as the app token `--app-hue`. The sidebar and the Settings
  window's page list are tinted toward it at the neutral surface's own lightness:
  `oklch(from var(--app-hue) <surface L> calc(c * 0.06) h)` on a light surface, `calc(c * 0.12)` on a dark
  one, so the surface keeps its lightness and only takes the hue's chroma. A
  window without a sidebar carries the tint in its toolbar strip. Nothing else takes the hue: the accent
  stays the owner's choice and marks interactive things, data hues stay data. The contrast checks run on the
  tinted surfaces.
- **Why:** With one layout and one dark sidebar, siblings (Daybook, Launcher, TimeTracker) looked the same at
  first glance. A tinted sidebar tells them apart across the screen, matches the Dock icon and keeps the
  family layout.
- **Rejected:** A colored strip or band (web chrome, not Mac); an accent per app (the accent is the owner's
  choice); a logo in the sidebar (small, competes with the content); `color-mix(in oklch, surface, hue)`
  (it pulls the surface toward the hue's lightness: a dark sidebar lifts, and indigo text fell below 3:1).
- **Reference:** DY `src/styles/palettes/sidebar-*.css`, `content-*.css` (DY ADR 0060).

### appearance (Choice)
- **Decision:** The look that applies is one attribute on `<html>`, `data-scheme` with the app's scheme name,
  plus `data-accent` (`system` or a hue); both are set before the first render and without transitions while
  they switch. Which schemes exist is the option:
- **Options:**
  - **Automatic / Light / Dark, one palette each** (no app today): `light.css` and `dark.css` cover the whole
    window; `settings.appearance` = system | light | dark; `lib/theme.ts` sets `data-scheme` before first
    render and follows macOS on Automatic; no accent choice. Simplest; fits one designed look.
  - **Automatic / Light / Dark, one palette each, plus an accent** (TB, LA, HA): as above, plus
    `settings.accent` System or one of nine hues, changed through the one writer; the current Settings page
    is filled with the accent. Fits one designed look that still lets the owner pick a color.
  - **A scheme per macOS mode plus an accent** (DY, TT, CM): schemes Default
    (dark sidebar, light content), Light and Dark from four palettes (content/sidebar × light/dark);
    `lightScheme`/`darkScheme` settings, no app mode override; accent System or one of nine hues. Fits apps
    with a sidebar look or accent-driven tints.
  - **Editor schemes** (DB): complete scheme files picked for light and dark.
- **Reference:** `@burrow/ui` theme (`applyAppearance`, `useAppearance`, `applyTextSize`).

### overlay-scrollbars (Recommended)
- **Decision:** No `::-webkit-scrollbar` rule anywhere (it makes WebKit draw a permanent bar). Avoid
  `scrollbar-gutter`: overlay bars take no space, so a gutter only adds an empty strip. Every user-scrollable
  box has the `.scroller` class (`overflow: auto; isolation: isolate`) and starts below its title row; menus
  and modals portal to `<body>`. Exception, recorded in an ADR: a scroller where an overlay bar would cover
  content the owner needs (e.g. a horizontal bar over the last row of a data grid) may reserve the space with
  `scrollbar-gutter: stable` or padding.
- **Why:** Native overlay bars appear only while scrolling, as on the Mac.
- **Rejected:** Styled bars; JS-faded bars; a stable gutter.
- **Reference:** DB `src/styles/base.css` `.scroller`; TB `src/styles/base.css`; `ux.md` → Scrollbars.

### motion-and-stable-controls (Core)
- **Decision:** Motion tokens only (`@burrow/ui`'s `styles/motion.css`: `--motion-fast` 120ms, `--motion-base`
  150ms, `--motion-slow` 200ms, `--motion-highlight` (an accent wash fading out) and, where something
  breathes, `--motion-pulse`; `--ease-out`, `--ease-in-out`; a global `prefers-reduced-motion` rule) and the
  `@burrow/ui` motion hooks (`useGlide`, `useListGlide`, `useHeightGlide`, `usePresence`, `useFlash`); an app
  keeps no motion module of its own. The stable-controls rule is `ux.md` → Stable controls;
  `scripts/dev/e2e.sh` checks it. A container with `data-motion-off` (`transition: none` on it and its children)
  shows a new state at once where a glide would mislead, e.g. a row of controls switching to another view.
- **Why:** Nothing jumps; the same click does the same thing again.
- **Reference:** `@burrow/ui` motion hooks and `styles/motion.css`; template `.claude/rules/stable-controls.md`.

### tooltip-host (Core)
- **Decision:** One `TooltipHost` per window takes over every `title`: after 450ms, instantly within 600ms of
  the last one, on keyboard focus, and for ellipsized text; below (above if no room), up to 420px, 8px inside
  the window; hidden by press, key, wheel or leaving. Tooltips end with the current binding from
  `useShortcuts`; none spells a key itself.
- **Why:** Native tooltips are slow, inconsistent and can hang over overlays.
- **Rejected:** Native `title`; a `<Tooltip>` wrapper per control.
- **Reference:** `@burrow/ui` `TooltipHost`.

## 7. Interaction

### menus-in-the-page (Core, from the first context menu or pop-up button)
- **Decision:** One in-app menu component draws every context menu and pop-up button: a store slice holds
  the open menu, `MenuHost` (once per window) draws it, `openMenu`/`openContextMenu` open it. It behaves
  like a macOS menu (placement at the mouse or under the button, Esc/outside/scroll/blur close, arrow and
  letter keys, submenus, focus return, ARIA roles); short choices are inline checked groups; a `PopUpButton`
  (TT) replaces `<select>`. The menu bar and tray stay native. A menu row that does what a command does is
  built from that command: an action on an item is declared once (`itemCommands`: title, `when(item)`,
  `run(item)`), and the page commands on the current item and every menu on a clicked item come from that
  table, the row with the command's key (`keys`, following rebinding). The menu owns only the order, labels
  by state (Unstar), submenus and `danger`; a command's title is written once, in Rust or in the page.
- **Why:** One look and keyboard behavior that follows the palettes and is testable. Rows written beside
  their commands drifted in four apps: a missing Open Database, Remove hidden where the command allowed it,
  "Close Year…" against "Close Tax Year…", no keys in any right-click menu.
- **Rejected:** Native menus with custom icons (no captions, tiles or palette colors; IPC per menu); a
  right-click menu with its own texts, conditions and runs; selecting the clicked row first so the current
  item's command applies (the menu then changes the selection).
- **Reference:** `@burrow/ui` `MenuHost`, `openMenu`, `openContextMenu`, `PopUpButton`, `itemCommands`;
  `ux.md` → Menus.

### palette-runs-the-menus (Core)
- **Decision:** ⌘K opens a command palette that lists every enabled menu-bar item from the same `MENUS`
  table (`menu_commands`), plus menus components offer while on screen (`usePaletteMenu`) and Settings pages
  from the registry. Ranked on the page: label starts with → a word starts with → every word → letters in
  order. Prefixes `>` commands plus app-specific ones. Page commands are snapshotted when it opens.
- **Why:** The palette and the menu bar can't disagree.
- **Rejected:** A separate palette list; page commands listed in Rust.
- **Reference:** `@burrow/ui` `Palette`, `ranked`; `burrow-tauri` `menu` `Plan::items` (the menu's commands);
  TB `src/palette/` for the rows an app builds.

### menu-bar-updated-in-place (Core)
- **Decision:** The menu bar and tray are built once and then updated item by item: `set_enabled` and
  `set_checked` for what the current place, view or settings change. They are rebuilt (`set_menu`) only
  when their items or keys change, e.g. a different set of views in a Go menu or a rebound key; the app
  remembers what the shown bar was built from and compares before rebuilding.
- **Why:** Each new menu bar makes macOS redraw every menu title, which flickers on every move.
- **Rejected:** Rebuilding the bar on every state change.
- **Reference:** `burrow-tauri` `menu` (`plan`, `Plan::update_from`, `MenuBar`); LA `tray.rs` for a tray.

### keyboard-first (Core)
- **Decision:** Every action is a command with a menu item, a palette entry and a rebindable shortcut (one
  binding per command: Settings → Shortcuts asks before taking a key another command holds, then moves it as
  one undo step). A shortcut is written with its modifiers in macOS order, ⌃⌥⇧⌘ then the key (⇧⌘K), as the
  native menu bar shows it. Shortcut rows are grouped by where the key works ("In every window", "In the main
  window", …); a row shows Reset only while its key differs from the default, and recording the default
  resets it. Each change is saved as one edit (set, clear or reset, with the commands it takes the key from)
  that Rust applies to the stored keys in one write, never as a whole map, so the main window and Settings
  cannot overwrite each other's changes. With ⌘ or ⌃ held, a shifted digit or punctuation key is named by
  its key (⇧⌘. is `Mod+Shift+.`). Menus in Mac order (App, File, Edit, …, View, Window, Help); Help has Open Log Folder and Show
  Data Folder. Bare keys never fire in text fields; plain-letter keys stay off menu items.
  `app:settings:<page>` deep-opens Settings. The page's one key handler decides for every command (overlays,
  held keys, IME, Esc order) and an action guards itself against a second run (`ux.md` → Keys, Hardening §5).
- **Reference:** `@burrow/ui` keys (`keyVerdict`, `chordLabel`, `matchesBinding`), page commands, `ShortcutRow`
  and `reassignQuestion`; `burrow-core` `keybindings` (`KeybindingsStore`, `KeyEdit`); `ux.md` → Keys; HA
  `lib/oneAtATime.ts`; LA `components/InlineText.tsx` (IME in an inline field).

### settings-window (Core)
- **Decision:** Settings is a window of its own (label `settings`, ~880×720, min 760×560, not
  maximizable, created hidden, overlay title bar) in System Settings layout: a 190px page list with a drag
  strip and a search field, groups and rows on `--settings-*` tokens. The search finds every row: each page
  module exports its rows (`id` = the row's `anchor`, `title` = its label, `keywords` for synonyms, `under` =
  the row to reveal while it is hidden), every `Row` has an anchor, and a test renders each page and fails on
  an anchor without an entry, an entry without its row or a title that isn't the label. Typing replaces the
  page list with one list of matching pages and rows ranked like the palette (`lib/rank.ts`); a row hit is
  two lines, the page as listed and the row's title below; ↵ or a click opens the page scrolled to the row
  and washes it in the accent once (`--motion-highlight`), again on every pick; the `under` row is revealed
  only while the row itself isn't on screen; ⌘F focuses the field. No
  headline repeats the one above it (page title, group heading, row label, row description); a page with one
  group may leave it without a heading. Changes apply at once (fields commit on blur or ↵; a value Rust refuses stays in the
  field with Rust's error below it, and Esc brings the saved value back); Esc, ⌘W and close hide it; it reopens on the same page. Rust broadcasts
  `settings_changed` to every window. Pages register in `registry/settingsPages.ts`; generic pages:
  Appearance, Shortcuts, Status (diagnostics), About, Privacy & Data. Settings → Status shows what Rust reports
  (`diagnostics_get`); its look and the copy on click are in `ux.md` → Settings.
- **Why:** It can stay open beside the main window, and a setting is found by its own name, as in System
  Settings.
- **Rejected:** A modal sheet; Settings as a view of the main window; searching page and group titles only
  (a hand-kept list drifts, one hit per page hides the rest); reading rows from the rendered pages at runtime;
  searching descriptions (keywords hold the synonyms).
- **Reference:** `@burrow/ui` settings (`SettingsWindow`, `searchSettings`, `settingsIndexProblems`, the blocks,
  fields, `ShortcutRecorder`, `StatusValue`); TB `src-tauri/src/window/settings.rs` (the window),
  `diagnostics/groups.rs` (`DiagnosticRow`).

## 8. Windows and lifecycle

### closing-keeps-running (Choice)
- **Decision:** Closing a window (red button, ⌘W) hides it; only Quit ends the app; `RunEvent::ExitRequested`
  without a code is ignored; windows are declared `visible: false` and shown by Rust, so `--hidden` never
  flashes them. Launch requests are held in `burrow_core::launch::LaunchQueue` until the page's `useLaunchEvents` listens.
- **Options:**
  - **Dock app** (TB, DB, HA, CM): no tray; the Dock icon, `show` or `focus` brings it back.
  - **Menu-bar app** (DY, TT, LA): a tray icon; the Dock icon only while a main or Settings window is
    open; launch at login as a LaunchAgent with `--hidden`.
- **Reference:** TB `src-tauri/src/app.rs`, `launch.rs`; DY `tray.rs`, `window/mod.rs` `set_dock_icon`.

### status-bar (Choice)
- **Options:**
  - **A status bar for app facts** (TB, TT, DB, CM): a ~32px row under the content panel on
    `--window-bg` for app-wide facts only (background work, sync state, a running timer, totals); view
    facts stay with the view; details in tooltips; the empty bar drags the window; remote activity fades in
    after 300ms. Use it when app facts need a home with the sidebar hidden.
  - **No status bar** (DY, LA, HA).

### global-shortcuts-release-only (Core, when the app has global shortcuts)
- **Decision:** Only release builds register global shortcuts (and the login item and CLI link); debug
  builds show no global hints and run commands through the CLI, palette or `js.sh`. Registration pauses
  while a shortcut is being recorded.
- **Why:** The debug app must not steal keys from the installed one.
- **Rejected:** Debug-only shortcuts (DY's first approach).
- **Reference:** DY `src-tauri/src/shortcuts/`.

### notifications-must-stay (Core, when the app posts notifications)
- **Decision:** The app reads its own notification settings from the UserNotifications framework
  (`UNUserNotificationCenter` → authorization status and alert style) at launch, on a regular interval and
  whenever a window gains focus, and keeps the answer in Rust (persistent, temporary, off, not asked,
  unknown); a change emits an event. Anything but persistent (unknown aside) is shown where the owner looks
  first (the app's start page) and in Settings, with one button: macOS's one-time question when it never
  asked, then the app's page in System Settings → Notifications
  (`x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=<bundle id>`). The bundle's
  `Info.plist` sets `NSUserNotificationAlertStyle` to `alert`. The debug build counts as persistent unless a
  dev variable names a state or asks for the real settings.
- **Why:** macOS shows a new app's notifications as temporary banners; a reminder posted while the owner is
  away disappears unseen. No app can set the style itself, so it has to notice and ask.
- **Rejected:** Trusting the default; asking once at setup without checking again; a status bar or badge
  only (easy to miss).
- **Reference:** HA `src-tauri/src/platform/notifications.rs` (`read`, `ask`, `permission`, `settings_url`),
  `notify/commands.rs` (`refresh`, `fix_notifications`), `today/steps.rs` `notifications_step`.

## 9. Optional capabilities

### mcp-server (Optional; ask the owner per app)
- **Decision:** A read-only MCP server as a subcommand of the same binary (`<app> mcp`, rmcp over stdio).
  Data tools read through the headless core (a read-only database open), so they work with the app closed;
  UI tools go over the app socket. Writes, if any, go through the socket as suggestions with source
  `claude` (`outside-writes-are-suggestions`). Install: `claude mcp add <app> -- ~/.local/bin/<app> mcp`.
  The server process outlives app updates, so it opens every store read-only (never the repairing loader),
  refreshes what it caches per call, and refuses commands marked `writes`. A read-only check on input that
  another program reads again (SQL for a server) refuses whatever the two could read differently.
- **Why:** Agents get the same answers as the app; writes stay human-reviewed.
- **Rejected:** A write-capable server; reusing a local HTTP API.
- **Note:** Not every app should expose its data to AI tools; Taskboard deliberately has none (company data
  goes through the company's own channels). Ask before adding one.
- **Reference:** TT `src-tauri/src/mcp/`; DB `src-tauri/src/mcp/`, `is_read_only`, `JsonStore::open_read_only`.

### outside-writes-are-suggestions (Optional)
- **Decision:** Writes from scripts, other apps or models land as stored suggestions with a `source`, shown
  for approval; `--final` writes directly, `--draft` wins over `--final`; approve and dismiss are undoable.
- **Why:** Scripts and models must not change the owner's data unseen.
- **Reference:** TT `db/stored_suggestions.rs`, `recordings/stored.rs`, `mcp/writes.rs`.

### socket-watch (Optional)
- **Decision:** A `watch` socket request keeps its connection: first the current state, then one JSON line
  per change (`{"event": …, "data": …}`), fed by the same emitters as the page; no replay; slow clients are
  dropped; `<app> watch` exits 2 when the app quits.
- **Why:** Siblings follow changes without polling.
- **Reference:** TT `src-tauri/src/watch.rs`.

### local-http-api (Optional)
- **Decision:** Off by default; `127.0.0.1:<port>/v1/<action>` runs the same actions as the CLI and links;
  Bearer token from the Keychain; refuses any `Origin` or wrong `Host` (DNS rebinding); bodies capped at
  16 KB, no chunking; a plain tokio reader, no new crates; at most 32 connections at once, counted before
  the token check, with a read timeout. A discovery file that holds the token or port is removed at start
  and when the feature goes off, by its computed path.
- **Why:** Automation tools that can't run a CLI; any local process and browser can reach the port.
- **Reference:** DY `src-tauri/src/http_api/`, `docs/automation.md`.

### inline-plugins (Optional)
- **Decision:** An optional feature is an inline `tauri::plugin::Builder` plugin with `init(config_dir)`, its
  own commands, state, settings file and capability; `build.rs` declares it (`InlinedPlugin`, a `COMMANDS`
  list kept in sync by a test); the frontend has `src/<feature>/{api.ts,apiMock.ts,types.gen.ts,install.ts}`
  and one line in `src/modules.ts`. Removing it = delete the folder plus one line each in `lib.rs`,
  `build.rs` and `modules.ts`.
- **Rejected:** Cargo features; separate crates.
- **Reference:** DB `src-tauri/src/stage/`, `src-tauri/build.rs`, `src/stage/`.

### native-window-layer (Optional)
- **Decision:** Panels, overlays and screen-edge windows beyond what Tauri offers go through one objc2
  layer: non-activating `NSPanel` class swaps, window levels, Space behavior, frames; pure placement rules
  unit-tested, applied on the main thread; focus is handed back only to an app on the current Space; a
  ready/painted handshake at alpha 0. Each window is its own page under `src/windows/<name>/` and its own
  Vite input. Overlays never navigate the main window.
- **Reference:** DY `window/native.rs`, `window/panel/`, `docs/windows.md`.

### outbound-action-log (Optional)
- **Decision:** Every action the app performs on the owner's behalf outside itself (a remote write, a
  sibling command, a status change) is recorded locally as metadata, not content, and pruned by age.
- **Options:**
  - **A viewer** (TB): shown in Settings → Status, exportable (CSV with formula cells defused).
  - **A rotated log file** (DY, ADR 0049): its own file beside the app log (`burrow-tauri`
    `log::log_builder_routing`), opened from Help → Open Log Folder.
- **Reference:** TB `diagnostics/sent.rs`; DY `action_log/`.

## 10. Process (carried by `.claude/` and docs, not ADRs)

- **Docs:** `docs/README.md` (index, binding rules, Sibling apps), `architecture.md` (Design rules, process
  model, repository map, webview hardening), `ux.md` (design language), `adapting.md` (Identity Release |
  Debug, Network hosts, Platform-specific code, Common changes, Conventions to keep), `testing.md`,
  feature pages added with their code, `adr/` (Nygard, one page, one record per decision: a change or an exception updates
  the record, the old choice moves to Rejected, Status gains a dated line; a new record only for a new
  topic; inherited records say so). Docs name
  files and symbols, never line numbers; the affected page changes in the same commit. A number (a limit, a
  timeout) is stated on one page and named by its constant elsewhere; a module list is checked against the
  folder when a module is added.
- **Rules:** `commits.md`, `testing.md`, `demo-data.md`, `stable-controls.md`, `robustness.md` (the short
  form of `hardening.md`), `agents.md` (each subagent's model), path-scoped
  `rust-test-conventions.md` and `ts-test-conventions.md` (test files only through the writer agents).
- **Agents:** `ci` (runs suites, distills pass/fail), `review-code-cleanliness` (read-only),
  `write-rust-unit-test`, `write-ts-unit-test`. Every agent, the templates', an app's own and an ad-hoc
  spawn, names its model: `haiku` to run and distill, `sonnet` to write and judge against a brief, `opus` only
  with a reason; an agent without one inherits Opus from the main session. Tests and lint never run at the same time (both regenerate
  `types.gen.ts`), and neither starts while an edit is in flight. Tests pin behavior through public
  interfaces only; no log assertions or call counts. A comment is not a spec: a finding that contradicts a
  test goes to the owner.
- **Skills:** `burrow:clean-up-code` before every commit, and before a release on the diff since the last tag; `ship-step` at the end of every step (clean up, review,
  fmt, ci, build + launch + drive + e2e + quit the debug app, docs + ADR + demo-data check, commit,
  versioned release, report).
- **Debug app:** whoever launches the debug app for a check (`scripts/dev/launch.sh`) quits it fully when
  done (`scripts/stop-app.sh <debug CLI path>`).
- **Commits:** every step ends in a commit; commit each green part; never push; sentence-case imperative
  subject ≤60 chars, no prefix or trailing period; stage by path.
- **Working across apps:** a session that changes another app runs every command from inside that app's
  folder: cargo reads `.cargo/config.toml` from the current folder, so a run started elsewhere writes the
  generated `types.gen.ts` into the wrong app. The agents a session offers are those of the repository it
  started in; for another app, follow that app's agent definitions by hand.
- **Git setup:** commit signing is off in each app's repo-local config, overriding the owner's global
  signing: `git config --local commit.gpgsign false` and `git config --local user.signingkey ""`.
  `.git/config` isn't committed, so each fresh clone or `git init` needs both lines again.
- **Plan:** `docs/plan/` (gitignored) holds only what is still to do: `README.md` with the steps and their
  status (PENDING → WORKING → DONE), one file per open step, `review.md` for the owner, `input/` for specs and mockups; a DONE step's file is deleted (`.claude/rules/plan.md`). Each step stands on its own so any
  session can pick it up, and one session may do several in a row.
- **Reviews:** a whole-app review follows `hardening.md` → Mode: review and writes `../review-<app>.md`
  with pattern tags; a pattern seen in a second app, or with a severe outcome, becomes a hardening rule.
