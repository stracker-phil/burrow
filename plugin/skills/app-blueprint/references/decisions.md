# Family decision catalog

The decisions the owner's macOS apps share. This file is the single maintained source; the apps' ADRs
are copies adapted to each app. It changes only with the owner's explicit consent (see `record.md`).

Each entry has a stable **slug** (templates reference it as `{{adr:<slug>}}`), its **Decision**, the **Why**,
what was **Rejected**, **Options** where apps legitimately differ, a **Reference** implementation to copy, and
the **Apps** line: each app's ADR number, `–` when the app has no record, `n/a` when the decision doesn't
apply, `dev` for a recorded deviation, `– (page)` when docs hold it without an ADR (counts as adopted). A short note in parentheses may follow any value.
A `–` on a **Choice** means the app hasn't recorded its pick yet: an owner decision for the align plan. App abbreviations: TB Taskboard, DY Daybook, TT TimeTracker,
DB DataBee, LA Launcher, HA Hamster, CM Claude Manager (paths in `apps.md`).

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
   links-navigate-and-prefill, logs-carry-no-content, tools-run-through-one-helper
4. Build and release: signing, release-versions, test-doubles-behind-test-util
5. Debug build: debug-build-on-demo-data, debug-secrets-in-memory, debug-hooks
6. Look: native-look, color-palettes, appearance, overlay-scrollbars, motion-and-stable-controls,
   tooltip-host
7. Interaction: menus-in-the-page, palette-runs-the-menus, menu-bar-updated-in-place, keyboard-first,
   settings-window
8. Windows and lifecycle: closing-keeps-running, status-bar, global-shortcuts-release-only, notifications-must-stay
9. Optional capabilities: mcp-server, outside-writes-are-suggestions, socket-watch, local-http-api,
   inline-plugins, native-window-layer, outbound-action-log
10. Process (no ADR; carried by `.claude/` and docs)
11. Catalog log

---

## 1. Architecture

### rust-owns-the-logic (Core)
- **Decision:** Every rule lives in Rust: storage, validation, settings sanitizing, ordering, filtering,
  grouping, date math, matching, the text the app shows. The page asks, renders and forwards intent.
- **Why:** One copy of each rule, unit-tested without a DOM.
- **Rejected:** Splitting logic between Rust and the page; the rule ends up duplicated or untested.
- **Reference:** any feature folder in TB `src-tauri/src/`; `docs/architecture.md` → Design rules.
- **Apps:** TB 0001 · DY 0001 · TT 0001 · DB 0001 · LA 0001 · HA 0001 · CM 0001

### ipc-in-api-files (Core)
- **Decision:** Only `src/api/index.ts` and `src/<module>/api.ts` import `@tauri-apps/*`; everything else
  imports the `api` object. UI tests mock exactly that (`createApiMock()`); `src/test/boundary.test.ts`
  fails on any other import.
- **Why:** One mockable, visible contract per module; a module can be removed as a folder.
- **Rejected:** `invoke`/`listen` scattered through components; one shared API file for all modules.
- **Reference:** TB `src/api/index.ts`, `src/test/apiMock.ts`, `src/test/boundary.test.ts`.
- **Apps:** TB 0002 · DY 0002 · TT 0002 · DB 0002 · LA 0002 · HA 0002 · CM 0002

### errors-as-kinds (Core)
- **Decision:** Every command returns `Result<T, AppError>`; `AppError` (thiserror) serializes to a stable
  `{ kind, message, field? }` (`code`/`details` only where a backend needs them, e.g. a database). The UI
  branches on `kind` only; `toAppError` maps unknown kinds to `io`. The socket and `--json` carry the same
  shape.
- **Why:** Parsing English messages is fragile.
- **Reference:** TB `src-tauri/src/error.rs`, `toAppError` in `src/api/index.ts`.
- **Apps:** TB 0003 · DY 0003 · TT 0003 · DB 0003 · LA 0003 · HA 0003 · CM 0003

### generated-ipc-types (Core)
- **Decision:** Every IPC type derives `ts_rs::TS` and exports camelCase to `src/api/types.gen.ts` (one
  file per module). `bun run types` regenerates; `bun run lint` fails when it differs from the committed
  file. `.cargo/config.toml` sets `TS_RS_EXPORT_DIR` and `TS_RS_LARGE_INT = "number"`. Hand-mirrored
  constants get a Rust test comparing them.
- **Why:** Hand-written mirrors drift.
- **Rejected:** Hand-written TS types; specta/tauri-specta; JSON Schema.
- **Reference:** templates `.cargo/config.toml`, `package.json` (`types`, `lint`).
- **Apps:** TB 0004 · DY 0004 · TT 0004 · DB 0014 · LA 0004 · HA 0004 · CM 0004

### panics-unwind (Core)
- **Decision:** The release profile keeps `panic = "unwind"`, so a bug fails one command. Locks go through
  the poison-tolerant `MutexExt`/`RwLockExt` (`lock.rs`); stores change a copy and swap it in after the
  save; a reachable `unwrap()` becomes an `AppError`; long-running tasks are supervised and restarted. A busy flag
  or activity set before a step is cleared by a drop guard, never by a line after the step.
- **Why:** These apps run all day; one bug must not kill them.
- **Rejected:** `panic = "abort"` (the template default); manual `catch_unwind`.
- **Reference:** TB `src-tauri/src/lock.rs`, template `Cargo.toml` `[profile.release]`; LA `devenv/mod.rs`
  `Finally`.
- **Apps:** TB 0005 · DY 0005 · TT 0014 · DB 0017/0047 · LA 0005 · HA 0005 · CM 0005

### small-feature-modules (Core)
- **Decision:** Folders by feature: `src-tauri/src/<feature>/` with pure logic, a thin `commands.rs` and its
  tests, and a matching `src/<feature>/`. The core never imports a feature; features register in an install
  list (`handlers.rs`, `src/modules.ts`). I/O at the edges, pure cores. A trait only when a second
  implementation exists today (fakes count); platform code (objc2) behind one module. Files over ~400 lines
  of production code are split in the same step, without asking. Dependencies point down: a command file
  holds commands only, a repository or helper module imports no feature, the shared state struct holds no
  store that one feature owns, and a pure helper exists once (Hardening §6).
- **Why:** The earlier apps stayed changeable exactly where this held.
- **Rejected:** Layering by type (all commands in one place); a trait per module.
- **Reference:** TB `src-tauri/src/handlers.rs`, `src/modules.ts`; DB `src/modules.ts` + registries.
- **Apps:** TB 0014 · DY 0034 · TT – (docs/adapting.md) · DB 0010/0015 · LA 0006 · HA 0006 · CM 0006

### one-write-path (Core)
- **Decision:** Every change to the app's data goes through one write function of the data layer, which
  validates, saves and announces it as an event (and records the inverse where the app has undo). No other
  code writes the data. External files the owner also edits (e.g. notes) get a single writer with per-file
  serialization, a fresh read, temp + rename, and retry on change; the check for a foreign change runs
  after the slow sync, right before the rename, and the rewrite keeps what the app does not model. Once the
  write is committed, a failed follow-up step (a refetch, a file removal) is logged and the command
  succeeds; a delete calls the one function that forgets everything pointing at the deleted id
  (Hardening §2).
- **Why:** One place for validation, events and undo; no lost concurrent edits.
- **Reference:** TB `Db::write`; TT `recordings::ops`; DY `vault::writer` (`NoteWriter::edit_note`).
- **Apps:** TB 0019 · DY 0015 · TT 0010 · DB 0007 · LA 0007 · HA 0007 · CM 0007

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
  fine for an app whose commands take no arguments (DB 0036).
- **Reference:** DY `src-tauri/src/bus/` + `docs/commands.md` (most complete); TB `src-tauri/src/bus/`.
- **Apps:** TB 0012 · DY 0017 · TT 0038 · DB 0036 (catalog) · LA 0008 · HA 0008/0046 (catalog) · CM 0008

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
- **Reference:** TB `src-tauri/src/instance.rs`, `ipc/`, `cli/`, `remote/`; DB 0005 for secret-safe handoff.
- **Apps:** TB 0008 · DY 0008 · TT 0017 · DB 0005 · LA 0009 · HA 0009 · CM 0009

### rust-formats-time-and-dates (Recommended)
- **Decision:** Timestamps are stored as UTC milliseconds (`i64`) or UTC text with ms; date math (local days,
  weeks, DST) is Rust. Dates, durations and labels are formatted by the platform, never by the app's own code:
  Rust with the macOS region (`NSDateFormatter`) is the default; the page may use the built-in `Intl` (e.g.
  relative times like "5 min ago" that tick every minute). No date-formatting library (moment, date-fns,
  dayjs) and no hand-written formatting logic in the page.
- **Why:** The platform knows the region's rules; no dependency and no hand-kept locale code.
- **Rejected:** A JS date library; hand-rolled formatting; local wall-clock storage.
- **Reference:** TT `db/time.rs`, `calendar/locale.rs`, `calendar/titles.rs`.
- **Apps:** TB – · DY – (`locale.rs` reads AppleLocale, no NSDateFormatter) · TT 0011/0025 · DB n/a · LA 0010
  · HA 0010 · CM 0010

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
- **Apps:** TB – (receiving: Daybook opens issues) · DY 0022/0031 · TT 0009 (receiving) · DB n/a · LA
  0011/0047 · HA 0011 · CM 0011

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
- **Apps:** – in every app (rule from the 2026-11-27 reviews, no ADR yet; the tray, menu and shortcut part
  holds in all seven since TT 1.6.0, LA 1.4.0 and CM 1.6.0; sync commands with I/O remain: TT review O2, HA
  O13 and keybindings, DY O17)

### idle-means-idle (Recommended)
- **Decision:** A hidden window stops its polls, clocks and event reloads and catches up once when it is
  shown (one `useDocumentVisible` hook that every interval hook takes). No subprocess runs on a timer while
  its subject is closed: a cheap process or notification check comes first. Tokio intervals set
  `MissedTickBehavior::Delay`; a duration measured across sleep, lock or idle is cut there; every debounce
  has a maximum wait. `docs/architecture.md` lists every timer with its period and what stops it.
- **Why:** The apps run all day, mostly hidden; several polled, re-rendered and ran `osascript` for windows
  nobody saw, and burst after wake.
- **Rejected:** Polling regardless of visibility; an unbounded debounce.
- **Reference:** TT `src/lib/useDocumentVisible.ts` (`useNow`, `useLiveReload`); DY `src/lib/visible.ts`,
  the vault watcher's cap, the call check's tick behavior. Hardening §1.
- **Apps:** TB – (since 1.27.1) · DY – (open: review O12–O15) · TT – (open: review O2) · DB – (Stage poll) ·
  LA – (open: review O12–O14) · HA – (no timers in the page) · CM – (watcher capped; refetch while hidden
  unchecked)

## 2. Data

### storage (Choice)
- **Decision:** App data lives in `~/Library/Application Support/<identifier>/`, files 0600 in a 0700 dir.
  Pick the lightest store that fits:
- **Options:**
  - **JSON files only** (DY 0012): settings and small state through `JsonStore`; no database until rows
    or queries demand one.
  - **SQLite through rusqlite** (TB 0019): bundled SQLite (FTS5), WAL, one writer + readers on blocking
    threads, numbered embedded migrations under `user_version`, a newer file refused. Split owner data from
    disposable caches into separate files (ATTACH) so a cache reset never deletes the owner's work.
    Pragmas are set per connection and per attached schema; the reader pool tries every reader before it
    waits.
  - **SQLite through sqlx** (TT 0006): async pool, `sqlx::migrate!` over `src-tauri/migrations/`,
    `open_read_only` for side processes (MCP), `open_memory` for tests, one repository module per table;
    `[profile.dev.package.libsqlite3-sys] opt-level = 3`.
  Settings, keybindings and UI state stay JSON in every option (they load before any database).
  Both SQLite options: the database file and its `-wal` and `-shm` are 0600 themselves; every write
  transaction begins immediate (`begin_write`), plain `begin` is for reads; "the open row" has a partial
  index and per-write lookups read by key; the performance test measures today on a seeded large database
  (Hardening §3).
- **Reference:** DY `store/json_file.rs`; TB `src-tauri/src/db/` (`migrate.rs`); TT `src-tauri/src/db/mod.rs`.
- **Apps:** TB 0019 (rusqlite) · DY 0012 (JSON) · TT 0006 (sqlx) · DB n/a (user's databases) · LA 0012 (JSON)
  · HA 0012 (rusqlite) · CM 0012 (JSON)

### json-stores-repair-on-load (Core)
- **Decision:** JSON stores go through `JsonStore` over `JsonFile`: atomic writes (a temp file with a random
  name, opened with `create_new`, synced, renamed), 0600, a missing file loads defaults, unknown keys are
  ignored, an unparsable file is moved aside as `<name>.<timestamp>.corrupt`. Only the app's own process
  repairs or moves a file: a CLI, MCP server or helper opens with `open_read_only`, which does neither and refuses
  saves. A read-then-write goes through `update(closure)` inside the store's gate (`update_async` from commands); a save that changes
  nothing is skipped. An index of folders that is lost is rebuilt from the folders, never started empty. One
  typed camelCase `Settings` model, ts-rs generated, repaired on every load and save
  (DY `Settings::from_json`, TB `Settings::repaired`). Optional features keep their settings in `<config>/<feature>.json`.
- **Why:** Hand edits or old files never break the app; a bad module value can't quarantine core settings.
- **Rejected:** A fixed `<name>.tmp` (two writers share it, and a link planted under that name is followed);
  the repairing loader in a side process (an old MCP process renamed the running app's live file).
- **Reference:** TB `src-tauri/src/store/`; DY `store/settings/`; DB `stage/settings.rs`, `JsonStore::open_read_only`; TT
  `Settings::peek`; LA `store/json_file.rs` `write_atomic`; HA `profiles::open`. Hardening §2.
- **Apps:** TB – (docs/architecture.md) · DY 0013 · TT 0006 · DB 0016 · LA 0013 · HA 0013 · CM 0013

### reads (Choice)
- **Options:**
  - **TanStack Query** (TB 0018, TT 0040): page reads go through hooks in `src/queries/` (`staleTime:
    Infinity`, no retry, one `queryClient` per window); `useEvents.ts` maps Rust events to the query keys
    they invalidate. zustand keeps UI-only state and writes. Best when the page pulls a lot of data.
    `invalidate` reruns a query that was fetching when the event came (a running read may have taken its
    rows before the change); every key is in the invalidation map or has a stated refresh trigger; no
    `useQuery` or effect fetch outside `src/queries/`; the client toasts every failed read unless a query
    opts out (`meta.quiet`).
  - **Store + pushes** (DY 0042, DB 0034): zustand slices, `useApiResult` for one-shot pulls, `usePushed`
    for Rust-pushed state. Best when Rust pushes most data or already decides staleness. Loads go through
    one versioned loader (the latest request wins; one in flight, one queued); per-session state carries its
    session id and leaves with the session.
  Both: while the next results load the previous ones stay, and nothing acts on them until the read settled
  (Hardening §5).
- **Rejected:** Version counters with hand-written re-reads (TT before 0040).
- **Reference:** TB `src/queries/`; TT `src/queries/queryClient.ts` (`invalidate`); HA
  `src/queries/queryClient.ts` (errors); DY
  `src/lib/useApiResult.ts`, `usePushed.ts`, the coalescing `loadHub`.
- **Apps:** TB 0018 · DY 0042 dev · TT 0040 · DB 0034 dev · LA 0014 · HA 0014 · CM 0014 (all TanStack Query)

### undo (Choice)
- **Options:**
  - **Ops with inverses** (TT 0010): every write is an `Op` with a computed inverse, applied in one
    transaction; a bounded, non-persisted undo/redo stack in `AppState`; every write path (UI, CLI, MCP)
    goes through ops. The history lock is held from reading the entry to applying it; a restore drops
    references to rows deleted since, so a failed undo never blocks the stack.
  - **Plan, review, apply** (DB 0007/0012): writes are planned in Rust with undo statements, held by id,
    shown for review, applied in one transaction. The webview applies by id only.
  - **No undo, "Change back to X"** (TB 0044): for writes to a remote service; the revert is a new write,
    labelled "Change back to …", never "Undo".
- **Reference:** TT `recordings::ops`, `tags::kept_on`; HA `Db::undo`; DB `db/plans.rs`.
- **Apps:** TB 0044 · DY – · TT 0010 · DB 0007 · LA 0015 (ops) · HA 0015 (ops) · CM 0015 (plans)

## 3. Security and network

### network-policy (Choice)
- **Decision:** Local first and offline by default. The webview never reaches the network (CSP
  `connect-src ipc: http://ipc.localhost`); links open in the browser through `tauri-plugin-opener`. No
  telemetry, update check or crash reporting. `docs/adapting.md` → Network hosts lists every host and
  listener; a new one needs an ADR and a row there.
- **Options:**
  - **No network** (TT 0013): no HTTP client in the crate; unit tests scan `cargo tree` and `Cargo.toml` for
    reqwest/hyper/ureq/updater.
  - **Listed hosts** (TB 0013, DY 0020): one HTTP client module (reqwest + rustls): DY `net.rs` with a fixed
    `HOSTS` list; TB `jira/gateway/http.rs` with a host list built per connection at runtime (TB 0020) and
    host helpers in `net.rs`. https only and no redirects in every client (an allowed host could otherwise
    forward a request with its headers anywhere); loopback http only under `cfg(test)`/debug. A clippy fence
    (`clippy.toml` `disallowed-types`) keeps reqwest inside that module.
    Remote APIs with broad tokens go through a typed gateway: a closed `Endpoint` enum, a guard table
    checked before the wire, no redirects, a size cap (TB 0025). An app that calls a remote API with a token
    lists every endpoint it uses with the token scope it needs in `docs/scopes.md`; a new endpoint adds its
    row in the same commit (TB `docs/scopes.md`).
  - **User-configured hosts only** (DB 0033): the only traffic is to hosts the owner typed in; no HTTP
    client at all. Decide and record what a non-loopback host gets: TLS, a warning or a refusal.
  A file saved from the network into a folder the owner opens carries `com.apple.quarantine`.
- **Reference:** DY `src-tauri/src/net.rs`; TB `issues/download.rs`; TB `src-tauri/src/jira/gateway/`, `src-tauri/clippy.toml`; TT
  `lib.rs` no-network tests.
- **Apps:** TB 0013/0020/0025 · DY 0020 · TT 0013 · DB 0033 (TLS open: review O1) · LA 0016 (none) · HA 0016
  (none) · CM 0016 (none)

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
- **Apps:** TB 0021 · DY 0020 (inside the network record; Keychain service = identifier) · TT n/a · DB 0004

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
  `<style>` elements, e.g. CodeMirror (DY, DB). Under the hardened runtime a missing entitlement fails
  silently (AppleScript error -1743): test every AppleScript/EventKit path in the **release** build.
- **Reference:** TB `src-tauri/src/window/navigation.rs`, template `tauri.conf.json`; TT `entitlements.plist`.
- **Apps:** TB 0049 · DY 0037 · TT 0033 · DB 0030 · LA 0017 · HA 0017 · CM 0017

### untrusted-content (Core, when the app shows outside content)
- **Decision:** The webview never sends executable payloads: it references backend-held intents by id (a
  planned write, a command id). Outside HTML is rendered from structured data in Rust or sanitized with a
  DOMPurify allow-list; links only https, opened in the browser. Remote images are fetched by Rust only
  (type and magic checks, size cap, no credentials) and served as `data:` URLs or through an app URI
  scheme (`register_asynchronous_uri_scheme_protocol`, added to the CSP); never base64 blobs over IPC for
  large files. A name from data is escaped before it enters generated CSS; decoding in render is guarded.
  The content of a folder the owner did not write (a cloned repository, a shared vault, a preset file) is
  outside content too: regular files only with a size cap, real paths compared, no symlink followed out of
  the root, and nothing it names runs on open, selection or a timer. Running needs a click, or a trust
  marker in the app's own data tied to a hash of what would run. A command takes the narrowest argument
  that does its job (a note path, a path the save panel returned), with one URL check per app.
- **Why:** Anyone who can edit the remote content writes into the app's webview.
- **Reference:** DB `db/plans.rs`, `save_paths.rs`, `TableFocus.tsx`; TB `src/lib/jiraHtml.ts`,
  `jira/gateway/avatar.rs`, `issues/inline_image.rs`; CM scan reads and the trust check before
  `claude mcp list`; DY `vault::commands::open_note`. Hardening §4.
- **Apps:** TB 0027/0032/0042 · DY 0037 (notes) · TT 0033 (titles) · DB 0012 · LA 0018 (trust marker open:
  review O1–O3) · HA 0018 · CM 0018 (allowed roots open: review S6, S7)

### links-navigate-and-prefill (Core)
- **Decision:** A URL-scheme link, and anything else a web page, a mail or a note can start, only shows a
  window, opens a page or overlay, or fills a form the owner then confirms. It never writes, sends, deletes,
  pauses, stops, runs stored SQL or scripts, or quits. Where one entry point serves both (CLI `open`, MCP
  `open`, a link), a `fromOutside` flag travels to the command that decides, and that command answers
  `confirmation_required` for anything that is not read-only. MCP and other model-facing tools refuse
  commands marked `writes`.
- **Why:** Any page or message can carry a link; the owner's click on it is not consent to its content.
- **Rejected:** An allowlist that includes writing commands; a token in the link (it ends up in notes and
  histories).
- **Reference:** TB `links.rs` (`LINKABLE_COMMANDS`, `LINKABLE_FAMILIES`); DB `db_commands.rs`
  `confirm_writes_from_outside`, `bus/catalog.rs` `CommandDef.writes`.
- **Apps:** TB – · DY dev (links run automation actions; owner decision open: review O1) · TT dev (links
  pause, stop and add rows; open: review O1) · DB 0049 · LA – (docs/architecture.md) · HA – (links only
  navigate) · CM – (URL ignored)

### logs-carry-no-content (Core)
- **Decision:** Log lines carry kinds, ids, counts and lengths: never a title, a name, a path under the home
  folder, a URL, SQL text or a server's error body. A parser error is logged by class and position (serde's
  message quotes its input). Text that reaches the log from outside (the socket, a link, the page) passes one
  `sanitize_log_text`, which bounds and escapes it and nothing more. An `AppError` is logged by its kind; a
  server's message by kind and code. The log folder is private from the start.
- **Why:** Logs are files the owner shares when something breaks, and they outlive the data.
- **Reference:** TB `commands.rs` `sanitize_log_text`, the gateway's parse errors; DB `error.rs`
  `AppError::log_summary` (kind and code); DY `NoteOp::kind`, `WriteError::kind`.
- **Apps:** TB – (.claude/rules/no-issue-data-on-disk.md; open: review O1) · DY – (since 1.6.0;
  `Actions.log` keeps content on purpose) · TT – · DB – (`AppError::log_summary`) · LA – · HA – · CM –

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
- **Apps:** TB – (`gh`; single flight open: review O12) · DY – (group kill open: review O19) · TT n/a · DB
  n/a · LA – (the reference) · HA – (`tmutil` with a timeout) · CM – (`connectors/run.rs`, a copy of LA's)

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
- **Apps:** TB 0053 · DY 0036 · TT 0032 · DB 0029 · LA 0019 · HA 0019 · CM 0019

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
- **Apps:** TB 0054 · DY 0035 · TT 0043, 0047 · DB 0038 · LA 0020 · HA 0020 · CM 0020

### test-doubles-behind-test-util (Core)
- **Decision:** Test doubles, fixtures and the demo seed compile under
  `cfg(any(test, feature = "test-util", debug_assertions))` in `src-tauri/src/test_support/`. The crate
  lists itself as a dev-dependency with `test-util`, so integration tests in `src-tauri/tests/` see them;
  release builds ship none.
- **Why:** Integration tests and the debug build need the doubles; release must not carry them.
- **Rejected:** Compiling them unconditionally; a separate crate.
- **Reference:** template `Cargo.toml` (`[features]`, `[dev-dependencies]`); TB `src-tauri/src/test_support/`.
- **Apps:** TB 0006 · DY 0006 · TT 0015 · DB 0019 · LA 0021 · HA 0021 · CM 0021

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
- **Options:** A remote service can be faked as a loopback server the real client talks to (TB 0022:
  exercises the real sync path), or as a stand-in CLI script for sibling apps (DY).
- **Reference:** TB for the identity consts and their tests (`src-tauri/src/lib.rs`, `tauri.debug.conf.json`)
  and the loopback fake (`test_support/demo/`, `fake_jira/`); TT for the first-run seed, `dev seed` and the
  `_REAL_` switch (`test_support/showcase/`, `dev.rs` `seed_first_run`, `real_capture`).
- **Apps:** TB 0011 · DY 0014/0033 · TT 0031 · DB 0028 · 0046 dev · LA 0022 · HA 0022 · CM 0022

### debug-secrets-in-memory (Core, when the app has secrets)
- **Decision:** Debug builds use an in-memory `SecretStore` seeded with a demo secret and never touch the
  Keychain; release uses the Keychain.
- **Why:** No Keychain prompt on every rebuild; no real token in a debug build.
- **Rejected:** A token file.
- **Reference:** TB `state.rs` `secret_store`; DB `secrets/mod.rs` `app_store()`.
- **Apps:** TB 0026 · DY dev (Keychain per identifier, 0033) · TT n/a · DB 0028

### debug-hooks (Core)
- **Decision:** Debug-only hooks (`#[cfg(debug_assertions)]`, `dev.rs` or `dev/`): `<APP>_WINDOW_FRAME="x,y,w,h"`,
  `<APP>_BACKGROUND=1` (no focus), `eval` over the socket (`@<label>` targets a window), demo-source
  switches; the zustand store on `window.<app>` with `VITE_DEV_HOOKS=1`. Scripts drive the running debug
  app without focus: `scripts/dev/launch.sh` (next to the terminal, refuses a stale bundle), `js.sh`,
  `screenshot.sh [--overlay]` (debug window only, also on another Space), `e2e.sh` (fails on ≥1px drift of
  panel, toolbar, first row or a clicked control), `screenshot-looks.sh`, a README-screenshots script.
  Never AppleScript clicks or keystrokes; never `open` (steals focus).
- **Reference:** templates `scripts/dev/*`; TB `src-tauri/src/dev/`, `scripts/dev/e2e.sh`.
- **Apps:** TB 0011 · DY – (docs/backend.md → Dev hooks) · TT 0031 · DB 0028 · LA 0023 · HA 0023 · CM 0023

## 6. Look

### native-look (Core)
- **Decision:** The app looks like the Mac apps beside it: system font (SF Pro) at macOS text styles,
  tabular figures, SF Mono only for machine text, no bundled fonts; neutral greys, inset groups (10–12px
  radius, no border), overlay title bar where empty chrome drags the window, AppKit control metrics, the
  accent only on interactive things, the sheet's default button the only filled one. Details in `ux.md`.
- **Why:** It sits beside Calendar and System Settings; the earlier web look was a dead end.
- **Rejected:** Cards with borders, filled web buttons, chips, repeated toolbars.
- **Options:** A main window may follow an owner-approved mockup in pixels (TB 0017, DY 0026); Settings
  and behavior still follow the family language. A tool whose content is code may keep editor fonts and
  schemes (DB 0035 dev).
- **Reference:** TB `docs/ux.md`, `src/styles/base.css`.
- **Apps:** TB 0010/0017 · DY 0011/0026 · TT 0024 · DB 0035 dev · LA 0024 · HA 0024 · CM 0024/0037

### color-palettes (Core)
- **Decision:** Every color is a CSS custom property defined in `src/styles/palettes/`; palettes of a kind
  define the same tokens; everything else uses `var()`, `color-mix()` or relative OKLCH. Vitest scans fail
  on a stray literal, a missing token (`src/styles/colors.test.ts`) or low contrast (`src/styles/contrast.test.ts`: 4.5:1 body,
  3:1 meta and large text). Data colors are named hues (Apple system colors), never free hex.
- **Why:** A new look is a palette file, not a refactor; a missing dark value fails a test, not a user.
- **Reference:** TB `src/styles/palettes/`, `src/styles/colors.test.ts`, `contrast.test.ts`, `contrast.ts`.
- **Apps:** TB 0007 · DY 0007 · TT 0016 · DB 0024/0041 · LA 0025 · HA 0025 · CM 0025

### appearance (Choice)
- **Options:**
  - **Automatic / Light / Dark, one palette each** (TB 0028): `light.css` and `dark.css` cover the whole
    window; `settings.appearance` = system | light | dark; `lib/theme.ts` sets `data-scheme` before first
    render and follows macOS on Automatic; no accent choice. Simplest; fits one designed look.
  - **Automatic / Light / Dark, one palette each, plus an accent** (LA 0026/0042): as above, plus
    `settings.accent` System or one of nine hues, changed through the one writer; the current Settings page
    is filled with the accent. Fits one designed look that still lets the owner pick a color.
  - **A scheme per macOS mode plus an accent** (DY 0009/0010/0038, TT 0021/0022/0035): schemes Default
    (dark sidebar, light content), Light and Dark from four palettes (content/sidebar × light/dark);
    `lightScheme`/`darkScheme` settings, no app mode override; accent System or one of nine hues. Fits apps
    with a sidebar look or accent-driven tints.
  - **Editor schemes** (DB 0024/0035): complete scheme files picked for light and dark.
- **Apps:** TB 0028 · DY 0038 dev · TT 0035 dev · DB 0035 dev · LA 0042 · HA 0026 (accent) · CM 0026

### overlay-scrollbars (Recommended)
- **Decision:** No `::-webkit-scrollbar` rule anywhere (it makes WebKit draw a permanent bar). Avoid
  `scrollbar-gutter`: overlay bars take no space, so a gutter only adds an empty strip. Every user-scrollable
  box has the `.scroller` class (`overflow: auto; isolation: isolate`) and starts below its title row; menus
  and modals portal to `<body>`. Exception, recorded in an ADR: a scroller where an overlay bar would cover
  content the owner needs (e.g. a horizontal bar over the last row of a data grid) may reserve the space with
  `scrollbar-gutter: stable` or padding.
- **Why:** Native overlay bars appear only while scrolling, as on the Mac.
- **Rejected:** Styled bars; JS-faded bars; a stable gutter.
- **Reference:** DB `src/styles/app.css` `.scroller`; TB `src/styles/base.css`; `ux.md` → Scrollbars.
- **Apps:** TB – (ux.md) · DY – (ux.md) · TT – (ux.md) · DB 0032 · LA 0027 · HA 0027 · CM 0027

### motion-and-stable-controls (Core)
- **Decision:** Motion tokens only (`src/styles/motion.css`: `--motion-fast` 120ms, `--motion-base` 150ms,
  `--motion-slow` 200ms, `--motion-highlight` (an accent wash fading out, ~1200–1600ms) and, where something
  breathes, `--motion-pulse`; `--ease-out`, `--ease-in-out`; a global `prefers-reduced-motion` rule) and the
  helpers in `src/lib/motion.ts` (`useGlide`, `useListGlide`, `useHeightGlide`, `usePresence`, `useFlash`).
  Stable controls: a click never changes what is under the cursor; lists keep their order while open;
  toggles keep their size (state by color, not an added icon); optional buttons keep their slot; what
  appears fades in, what moves glides; folding into "…" follows the window width only. `scripts/dev/e2e.sh`
  checks it. The same holds in time: a view of one entity is keyed by it (`key={id}`, sibling components
  with different keys), a removed row keeps its place until the pointer leaves, and results of the previous
  query stay while the next load (Hardening §5). A container with `.motion-off` (`transition: none` on it and its children) shows a new state at
  once where a glide would mislead, e.g. a row of controls switching to another view (TT `src/styles/motion.css`).
- **Why:** Nothing jumps; the same click does the same thing again.
- **Reference:** TB `src/lib/motion.ts` (+ tests), `src/styles/motion.css`, `.claude/rules/stable-controls.md`.
- **Apps:** TB – (ux.md) · DY – (ux.md) · TT – (ux.md) · DB 0041 · LA 0028 · HA 0028 · CM 0028

### tooltip-host (Core)
- **Decision:** One `TooltipHost` per window takes over every `title`: after 450ms, instantly within 600ms of
  the last one, on keyboard focus, and for ellipsized text; below (above if no room), up to 420px, 8px inside
  the window; hidden by press, key, wheel or leaving. Tooltips end with the current binding from
  `useShortcuts`; none spells a key itself.
- **Why:** Native tooltips are slow, inconsistent and can hang over overlays.
- **Rejected:** Native `title`; a `<Tooltip>` wrapper per control.
- **Reference:** TB `src/components/TooltipHost.tsx`.
- **Apps:** TB – (ux.md) · DY 0039 · TT 0052 · DB 0040 · LA 0029 · HA 0029 · CM 0029

## 7. Interaction

### menus-in-the-page (Core, from the first context menu or pop-up button)
- **Decision:** One in-app menu component draws every context menu and pop-up button: a store slice holds
  the open menu, `MenuHost` (once per window) draws it, `openMenu`/`openContextMenu` open it. It behaves
  like a macOS menu (placement at the mouse or under the button, Esc/outside/scroll/blur close, arrow and
  letter keys, submenus, focus return, ARIA roles); short choices are inline checked groups; a `PopUpButton`
  (TT) replaces `<select>`. The menu bar and tray stay native.
- **Why:** One look and keyboard behavior that follows the palettes and is testable.
- **Rejected:** Native menus with custom icons (no captions, tiles or palette colors; IPC per menu).
- **Reference:** TB `src/components/menu/`, `src/state/slices/menu.ts`, `ux.md` → Menus; TT `PopUpButton`.
- **Apps:** TB 0034 · DY 0040 (on first need) · TT 0037 · DB 0045 · LA 0030 · HA 0030 · CM 0030

### palette-runs-the-menus (Core)
- **Decision:** ⌘K opens a command palette that lists every enabled menu-bar item from the same `MENUS`
  table (`menu_commands`), plus menus components offer while on screen (`usePaletteMenu`) and Settings pages
  from the registry. Ranked on the page: label starts with → a word starts with → every word → letters in
  order. Prefixes `>` commands plus app-specific ones. Page commands are snapshotted when it opens.
- **Why:** The palette and the menu bar can't disagree.
- **Rejected:** A separate palette list; page commands listed in Rust.
- **Reference:** TB `src-tauri/src/menu/palette.rs`, `src/palette/`.
- **Apps:** TB 0043 · DY 0041 · TT 0039 · DB 0036 dev/0042 · LA 0031 · HA 0031 · CM 0031

### menu-bar-updated-in-place (Core)
- **Decision:** The menu bar and tray are built once and then updated item by item: `set_enabled` and
  `set_checked` for what the current place, view or settings change. They are rebuilt (`set_menu`) only
  when their items or keys change, e.g. a different set of views in a Go menu or a rebound key; the app
  remembers what the shown bar was built from and compares before rebuilding.
- **Why:** Each new menu bar makes macOS redraw every menu title, which flickers on every move.
- **Rejected:** Rebuilding the bar on every state change.
- **Reference:** TB `src-tauri/src/menu/place.rs` (`show`, `update`, `BUILT_VIEWS`); TT `menu/sync.rs`;
  LA `src-tauri/src/menu/mod.rs` (`refresh`), `tray.rs`.
- **Apps:** TB – (commit "Switch views instantly; update menus in place") · DY – · TT – · DB –
  (docs/backend.md → Native menu) · LA – (commit "Rebuild the menu bar and tray only when they change") · HA
  0032 · CM 0032

### keyboard-first (Core)
- **Decision:** Every action is a command with a menu item, a palette entry and a rebindable shortcut (one
  binding per command: Settings → Shortcuts asks before taking a key another command holds, then moves it as
  one undo step). Shortcut rows are grouped by where the key works ("In every window", "In the main
  window", …); a row shows Reset only while its key differs from the default, and recording the default
  resets it. Menus in Mac order (App, File, Edit, …, View, Window, Help); Help has Open Log Folder and Show
  Data Folder. Bare keys never fire in text fields; plain-letter keys stay off menu items.
  `app:settings:<page>` deep-opens Settings. The page's one key handler decides for every command: window
  keys are skipped while a palette, sheet or menu is open; a held key (`e.repeat`) never repeats an action
  that writes; Return that confirms composed text (`isComposing`) is ignored; Esc closes the topmost overlay
  only. An action reachable by button, key and palette guards itself against a second run (the guard sits
  in the action, not on the button).
- **Reference:** DY `src/commands/index.ts` (`handleKeydown`), TB `takenByOverlay`, HA
  `commands/pageKeys.ts` and `components/Modal.tsx` (sheet stack), LA `components/InlineText.tsx` (IME);
  `ux.md` → Keys; LA `src/settings/shortcuts/` (Reassign, Reset); HA `lib/oneAtATime.ts`.
- **Apps:** TB – (ux.md) · DY – (ux.md) · TT 0050 · DB 0036/0042 · LA 0032/0045 · HA 0033 · CM 0033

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
  group may leave it without a heading. Changes apply at once (fields commit on blur or ↵ and show Rust's
  field error below); Esc, ⌘W and close hide it; it reopens on the same page. Rust broadcasts
  `settings_changed` to every window. Pages register in `registry/settingsPages.ts`; generic pages:
  Appearance, Shortcuts, Status (diagnostics), About, Privacy & Data. Settings → Status shows what Rust reports
  (`diagnostics_get`): groups of rows, each a value and maybe a command button. Only ok, warning and error values
  carry an icon; info values have none. Every value is a button that copies it (a path in full,
  `DiagnosticRow.copy_text`) and confirms with a "Copied <label>" toast; on hover or focus a clipboard icon takes
  the tone icon's place, or appears left of an info value. Values are right-aligned, so the icon moves nothing.
- **Why:** It can stay open beside the main window, and a setting is found by its own name, as in System
  Settings.
- **Rejected:** A modal sheet; Settings as a view of the main window; searching page and group titles only
  (a hand-kept list drifts, one hit per page hides the rest); reading rows from the rendered pages at runtime;
  searching descriptions (keywords hold the synonyms).
- **Reference:** TB `src-tauri/src/window/settings.rs`, `src/windows/settings/`, `src/components/settings/`;
  LA `src/registry/settingsPages.ts` (`searchSettings`), `src/settings/SettingsWindow.tsx`,
  `src/settings/controls.tsx` (`useScrollTarget`), `src/settings/searchIndex.test.tsx`;
  TB src/components/settings/status/StatusPage.tsx (DiagnosticValue), src/lib/clipboard.ts (copyWithToast),
  src-tauri/src/diagnostics/groups.rs (DiagnosticRow).
- **Apps:** TB 0010 · DY – (ux.md, original) · TT 0034/0049/0051 · DB 0031/0042 · LA 0033/0045/0046 · HA 0034
  · CM 0034

## 8. Windows and lifecycle

### closing-keeps-running (Choice)
- **Decision:** Closing a window (red button, ⌘W) hides it; only Quit ends the app; `RunEvent::ExitRequested`
  without a code is ignored; windows are declared `visible: false` and shown by Rust, so `--hidden` never
  flashes them. Launch requests are queued in Rust and pulled by the page (`take_launch_events`).
- **Options:**
  - **Dock app** (TB 0016, DB 0037): no tray; the Dock icon, `show` or `focus` brings it back.
  - **Menu-bar app** (DY, TT 0007): a tray icon; the Dock icon only while a main or Settings window is
    open; launch at login as a LaunchAgent with `--hidden`.
- **Reference:** TB `src-tauri/src/app.rs`, `launch.rs`; DY `tray.rs`, `window/mod.rs` `set_dock_icon`.
- **Apps:** TB 0016 · DY – (ux.md) · TT 0007 · DB 0037 · LA 0034 (menu bar) · HA 0035 · CM 0035 (Dock)

### status-bar (Choice)
- **Options:**
  - **A status bar for app facts** (TB 0060, TT 0036): a ~32px row under the content panel on
    `--window-bg` for app-wide facts only (background work, sync state, a running timer, totals); view
    facts stay with the view; details in tooltips; the empty bar drags the window; remote activity fades in
    after 300ms. Use it when app facts need a home with the sidebar hidden.
  - **No status bar** (the earlier default of `native-look`).
- **Apps:** TB 0060 · DY – · TT 0036 · DB 0043 · LA 0035 (none) · HA 0036 (none) · CM 0036

### global-shortcuts-release-only (Core, when the app has global shortcuts)
- **Decision:** Only release builds register global shortcuts (and the login item and CLI link); debug
  builds show no global hints and run commands through the CLI, palette or `js.sh`. Registration pauses
  while a shortcut is being recorded.
- **Why:** The debug app must not steal keys from the installed one.
- **Rejected:** Debug-only shortcuts (DY 0018, superseded).
- **Reference:** DY `src-tauri/src/shortcuts/`.
- **Apps:** TB n/a (none) · DY 0030 · TT 0031 · DB n/a · LA 0036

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
- **Apps:** TB – · DY – · TT n/a · DB n/a · LA n/a · HA 0093 · CM n/a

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
- **Apps:** TB n/a (owner's choice: none) · DY n/a · TT 0048 · DB 0025

### outside-writes-are-suggestions (Optional)
- **Decision:** Writes from scripts, other apps or models land as stored suggestions with a `source`, shown
  for approval; `--final` writes directly, `--draft` wins over `--final`; approve and dismiss are undoable.
- **Why:** Scripts and models must not change the owner's data unseen.
- **Reference:** TT `db/stored_suggestions.rs`, `recordings/stored.rs`, `mcp/writes.rs`.
- **Apps:** TB n/a · DY n/a · TT 0028/0041 · DB n/a

### socket-watch (Optional)
- **Decision:** A `watch` socket request keeps its connection: first the current state, then one JSON line
  per change (`{"event": …, "data": …}`), fed by the same emitters as the page; no replay; slow clients are
  dropped; `<app> watch` exits 2 when the app quits.
- **Why:** Siblings follow changes without polling.
- **Reference:** TT `src-tauri/src/watch.rs`.
- **Apps:** TB – · DY n/a (uses TT's) · TT 0029 · DB –

### local-http-api (Optional)
- **Decision:** Off by default; `127.0.0.1:<port>/v1/<action>` runs the same actions as the CLI and links;
  Bearer token from the Keychain; refuses any `Origin` or wrong `Host` (DNS rebinding); bodies capped at
  16 KB, no chunking; a plain tokio reader, no new crates; at most 32 connections at once, counted before
  the token check, with a read timeout. A discovery file that holds the token or port is removed at start
  and when the feature goes off, by its computed path.
- **Why:** Automation tools that can't run a CLI; any local process and browser can reach the port.
- **Reference:** DY `src-tauri/src/http_api/`, `docs/automation.md`.
- **Apps:** TB – · DY 0021 · TT – · DB – (Stage listener only)

### inline-plugins (Optional)
- **Decision:** An optional feature is an inline `tauri::plugin::Builder` plugin with `init(config_dir)`, its
  own commands, state, settings file and capability; `build.rs` declares it (`InlinedPlugin`, a `COMMANDS`
  list kept in sync by a test); the frontend has `src/<feature>/{api.ts,apiMock.ts,types.gen.ts,install.ts}`
  and one line in `src/modules.ts`. Removing it = delete the folder plus one line each in `lib.rs`,
  `build.rs` and `modules.ts`.
- **Rejected:** Cargo features; separate crates.
- **Reference:** DB `src-tauri/src/stage/`, `src-tauri/build.rs`, `src/stage/`.
- **Apps:** TB – · DY – · TT – · DB 0010/0015/0016

### native-window-layer (Optional)
- **Decision:** Panels, overlays and screen-edge windows beyond what Tauri offers go through one objc2
  layer: non-activating `NSPanel` class swaps, window levels, Space behavior, frames; pure placement rules
  unit-tested, applied on the main thread; focus is handed back only to an app on the current Space; a
  ready/painted handshake at alpha 0. Each window is its own page under `src/windows/<name>/` and its own
  Vite input. Overlays never navigate the main window.
- **Reference:** DY `window/native.rs`, `window/panel/`, `docs/windows.md`.
- **Apps:** TB – · DY 0016/0027 · TT – (timer and away panels) · DB – · LA 0037

### outbound-action-log (Optional)
- **Decision:** Every action the app performs on the owner's behalf outside itself (a remote write, a
  sibling command, a status change) is recorded locally as metadata, not content, pruned by age, shown in
  Settings → Status, exportable (CSV with formula cells defused).
- **Reference:** TB `diagnostics/sent.rs`; DY `action_log/`.
- **Apps:** TB 0048 · DY – (docs/backend.md) · TT – · DB –

## 10. Process (carried by `.claude/` and docs, not ADRs)

- **Docs:** `docs/README.md` (index, binding rules, Sibling apps), `architecture.md` (Design rules, process
  model, repository map, webview hardening), `ux.md` (design language), `adapting.md` (Identity Release |
  Debug, Network hosts, Platform-specific code, Common changes, Conventions to keep), `testing.md`,
  feature pages added with their code, `adr/` (Nygard, one page, never edited once accepted; a new record
  supersedes; Status dated; Decision names rejected alternatives; inherited records say so). Docs name
  files and symbols, never line numbers; the affected page changes in the same commit. A number (a limit, a
  timeout) is stated on one page and named by its constant elsewhere; a module list is checked against the
  folder when a module is added.
- **Rules:** `commits.md`, `testing.md`, `demo-data.md`, `stable-controls.md`, `robustness.md` (the short
  form of `hardening.md`), path-scoped
  `rust-test-conventions.md` and `ts-test-conventions.md` (test files only through the writer agents).
- **Agents:** `ci` (runs suites, distills pass/fail), `review-code-cleanliness` (read-only),
  `write-rust-unit-test`, `write-ts-unit-test`. Tests and lint never run at the same time (both regenerate
  `types.gen.ts`), and neither starts while an edit is in flight. Tests pin behavior through public
  interfaces only; no log assertions or call counts. A comment is not a spec: a finding that contradicts a
  test goes to the owner.
- **Skills:** `clean-up-code` before every commit; `ship-step` at the end of every step (clean up, review,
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
  `.git/config` isn't committed, so each fresh clone or `git init` needs both lines again. (TB, DY, TT, DB)
- **Plan:** `docs/plan/` (gitignored) holds the step plan; one step per session; PENDING → DONE on commit.
- **Reviews:** a whole-app review follows `hardening.md` → Mode: review and writes `../review-<app>.md`
  with pattern tags; a pattern seen in a second app, or with a severe outcome, becomes a hardening rule.

## 11. Catalog log

Every approved change, newest first: date, what changed, the app it came from, the owner's approval.

- 2026-11-27: After the first review round of all seven apps (`review-<app>.md`): new `hardening.md` (rules,
  checks, references, shared helpers, the review mode) and the template rule `robustness.md`; new entries
  main-thread-only-dispatches, idle-means-idle, links-navigate-and-prefill, logs-carry-no-content,
  tools-run-through-one-helper; additions to panics-unwind, small-feature-modules, one-write-path,
  commands-in-rust, cli-asks-the-running-app, storage, json-stores-repair-on-load, reads, undo,
  network-policy, secrets-in-keychain, untrusted-content, debug-build-on-demo-data,
  motion-and-stable-controls, keyboard-first, mcp-server, local-http-api and Process; Hamster and Claude
  Manager added to apps.md; Apps lines for Launcher, Hamster and Claude Manager from their founding ADRs;
  templates (CLAUDE.md, ship-step, architecture.md, app-pids.sh) and align/new-app follow. The owner asked
  for the update as a whole in the session; the single texts were not approved one by one.
- 2026-11-28: After the cross-app fix round (`review-family.md`; TB 1.27.1, DY 1.6.0, TT 1.6.0, LA 1.4.0, HA
  1.42.1, CM 1.6.0, DB committed and unreleased): references in hardening.md and the new entries point at
  the code as fixed; Process gained "Working across apps". Same standing as the entry above.
- 2026-11-28: notifications-must-stay (new), from Hamster ADR 0093, approved by the owner.

- 2026-11-12: settings-window and ux.md Settings: Status values copy on click, icons only for ok/warning/error, from
  Taskboard (commit "Copy Status values on click; drop info icons"), approved by the owner.
- 2026-11-12: Apps lines for DataBee ADRs 0040–0047; template launch.sh watches build.rs and capabilities;
  templates build only the .app (no .dmg), approved by the owner.
- 2026-11-12: settings-window: the `under` row gives way to the row itself; motion-and-stable-controls names
  `--motion-highlight` and `--motion-pulse`; template launch.sh counts the demo seed as source; Apps lines for
  TimeTracker ADRs 0048–0052; from TimeTracker, approved by the owner.
- 2026-11-12: menu-bar-updated-in-place (new), from Taskboard and Launcher, approved by the owner.
- 2026-11-12: Template CLAUDE.md lists scripts/stop-app.sh and the major-release approval, approved by the
  owner.
- 2026-11-12: sibling-apps-talk-through-the-cli: the output a sibling reads is a contract (tests, owner
  approval for breaking changes), also in ship-step step 7, from Launcher ADR 0047, approved by the owner.
- 2026-11-12: Launcher added to apps.md, approved by the owner.
- 2026-11-12: settings-window: the search finds every row (drift-tested index, two-line hits, accent wash);
  no headline repeats, from Launcher ADRs 0045/0046, approved by the owner.
- 2026-11-12: keyboard-first: Reassign instead of a warning; Reset only off the default; rows by where keys
  work, from Launcher ADRs 0032/0045, approved by the owner.
- 2026-11-12: appearance: option one palette per mode plus an accent, from Launcher ADR 0042, approved by the
  owner.
- 2026-11-12: ux.md Settings: inset group metrics, accent current page, search results, no repeated
  headlines, from Launcher ADRs 0042/0045/0046, approved by the owner.
- 2026-11-11: Process: Git setup turns commit signing off in the repo-local config (new-app step 2),
  from Taskboard, Daybook, TimeTracker and DataBee, approved by the owner.
- 2026-11-11: Process: quit the debug app after testing it (ship-step step 4 and the template), from
  Taskboard, approved by the owner.
- 2026-11-11: release-versions: a major bump needs the owner's approval; breaking changes are minor, from
  TimeTracker ADR 0047, approved by the owner.
- 2026-11-11: Added the Recommended kind; overlay-scrollbars and rust-formats-time-and-dates became
  Recommended (gutter exception by ADR; platform formatting, `Intl` allowed, no date library); `.motion-off`
  in motion-and-stable-controls (from TimeTracker); `docs/scopes.md` under network-policy (from Taskboard);
  clean-build template reads the package name from Cargo.toml (from TimeTracker); approved by the owner.
- 2026-11-11: Corrected references and Apps lines after the Daybook, Taskboard and TimeTracker dry runs
  (network-policy, menus-in-the-page, json-stores-repair-on-load, overlay-scrollbars, debug-build-on-demo-data,
  debug-hooks, one-write-path, sibling-apps-talk-through-the-cli, Apps notation, hardened-runtime CSP),
  approved by the owner.
- 2026-11-11: Catalog created from Taskboard, Daybook, TimeTracker and DataBee (owner asked for it).
