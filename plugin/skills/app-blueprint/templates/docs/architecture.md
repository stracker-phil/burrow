# Architecture

__FILL: two sentences: what the app is and its main moving parts.__

## Design rules

These rules hold everywhere in the code. Keep them when you change things.

1. **Rust owns the logic; React only renders** ({{adr:rust-owns-the-logic}}). Validation, ordering,
   filtering, grouping, dates and the CLI are Rust. The page asks, renders and forwards intent.
2. **IPC only in `api.ts` files** ({{adr:ipc-in-api-files}}). Only `src/api/index.ts` (and
   `src/<module>/api.ts`) imports `@tauri-apps/*`. Everything else imports the `api` object, which is also
   what UI tests mock. `src/test/boundary.test.ts` enforces it.
3. **Errors are data** ({{adr:errors-as-kinds}}). Every command returns `Result<T, AppError>`, serialized as
   `{ kind, message, field? }`. The UI branches on `kind` only.
4. **Types are generated** ({{adr:generated-ipc-types}}). Every type crossing IPC derives `ts_rs::TS` and
   exports to `src/api/types.gen.ts` (camelCase). Never edit the generated file.
5. **Panics unwind** ({{adr:panics-unwind}}). A bug fails one command, not the app. Locks are taken with the
   poison-tolerant helpers in `lock.rs`.
6. **No color literal outside `src/styles/palettes/`** ({{adr:color-palettes}}). A Vitest scan enforces it.
7. **The look is native and light** ({{adr:native-look}}, [ux.md](ux.md)).
8. **One write path into the data** ({{adr:one-write-path}}). Every change goes through the data layer's one
   write function, which validates, saves and announces it as an event. No other code writes the data.
9. **Commands live in Rust** ({{adr:commands-in-rust}}). Menus, shortcuts, the palette and the CLI run
   commands of one bus by id; links run only the ones that navigate (rule 15).
10. **Small feature modules** ({{adr:small-feature-modules}}): by feature, pure cores, ports only where a
    swap is real, files under ~400 lines.
11. **Debug is a separate app on demo data** ({{adr:debug-build-on-demo-data}}); nothing in the repo carries
    real data ([`demo-data.md`](../.claude/rules/demo-data.md)).
12. **Local first** ({{adr:network-policy}}): offline by default, network only as that record allows,
    secrets in the Keychain.
13. **The main thread only dispatches.** Commands that touch files, a database, a subprocess, the tray or a
    menu are `async`; menu, tray and window calls run on the main thread and never under a lock.
14. **Logs carry no content:** kinds, ids, counts and lengths only.
15. **Outside input is narrow:** links navigate and prefill, commands take the narrowest argument, files
    from folders the owner did not write are read with a cap and run nothing
    ([`robustness.md`](../.claude/rules/robustness.md)).

## Burrow

__App__ builds on Burrow, the family's shared code, pinned by one release tag: `@burrow/ui` in
`package.json` (components, hosts, motion, the shared stylesheets and the token contract), `burrow-core` and
`burrow-tauri` in `src-tauri/Cargo.toml` (lock, files and JSON stores, instance and socket, the bus and menu
bar, launch queue, log setup, navigation guard). The app keeps its domain, its `AppError`, its palettes and
its texts; it adds to a shared piece through one wrapper. Burrow's `docs/ui.md` and `docs/crates.md` list
what each export does; moving to a newer tag is the blueprint's `upgrade` mode.

## Process model

- One process holds the window(s); the same binary is the CLI. The first process binds `__app__.sock` and
  holds `__app__.lock` in the config dir; a second one hands its request over and exits
  ({{adr:cli-asks-the-running-app}}).
- Windows are declared `visible: false` and shown by Rust, so `--hidden` never flashes them. Closing hides;
  only Quit ends the app.
- Launch requests (opened files, links, CLI messages) wait in a `burrow_core::launch::LaunchQueue` until the
  page listens: `on_page_load` calls `hold`, and the page's `useLaunchEvents` (`@burrow/ui`) starts delivery.
- `__app__://` links arrive through `tauri-plugin-deep-link` and only show a window, open a page or overlay,
  or prefill a form the owner then confirms; none writes, sends, deletes, runs or quits
  ({{adr:links-navigate-and-prefill}}).
- The log plugins start the logger (`burrow_tauri::log`); state that can log at startup opens in
  `burrow_tauri::log::after_logging`, never before `tauri::Builder`.
- __FILL: background tasks, their supervision and events.__

### Timers

Every interval, poll and debounce, in Rust and in the page. A hidden window stops its own.

| Timer | Period | Runs while | Does |
|---|---|---|---|
| __FILL: one row per timer__ | | | |

## Data

__FILL: the chosen storage (files, tables, migrations), the write path, the events it emits, the JSON stores
(`JsonStore`: atomic with a random temp name, 0600 in a 0700 dir, defaults for missing files, unparsable
files moved aside by the app's own process only; side processes open read-only).__

## Repository map

__FILL: `src-tauri/src/` and `src/` by feature folder, one line each, as the code is added.__

## Webview hardening

- CSP in `src-tauri/tauri.conf.json` (`csp` and `devCsp`): `script-src 'self'`, `style-src-elem 'self'`, no
  frames, objects, base URI or form actions, `connect-src` only to IPC ({{adr:hardened-runtime}}).
- `burrow_tauri::navigation::guard()` keeps every webview on the app's own pages; web links go through
  `open_url`.
- The bundle is signed with the hardened runtime (`scripts/sign-app.sh`).

## Platform

macOS on Apple Silicon only; see [adapting.md](adapting.md) for every macOS- or name-specific place.
