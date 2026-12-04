# Adapting __App__

Everything that is specific to the name, to macOS or to the owner's setup, for renaming, porting or forking.
`CLAUDE.md` points to `.claude/rules/`; the `ship-step` skill runs after every step; `.claude/agents/` hold
the subagents for tests, suites and reviews. Every new name-, path- or platform-specific place gets a row here.

## Family catalog

Last aligned with the catalog: __FILL: the date of the last `burrow:app-blueprint align` audit, YYYY-MM-DD__.
The next adoption or upgrade checks each entry of the catalog's `references/log.md` after this date and
moves the date forward when its plan is done.

## Identity

| What | Release | Debug | Where |
|---|---|---|---|
| Product name | `__App__` | `__App__ (Debug)` | `tauri.conf.json` `productName` and window title, `tauri.debug.conf.json`, `lib.rs` `APP_NAME` (also the Keychain service; an app without secrets drops this note), `index.html` |
| Bundle identifier | `__BUNDLE_PREFIX__.__app__` | `__BUNDLE_PREFIX__.__app__.debug` | both configs and `lib.rs` `IDENTIFIER` (tested); names the config dir and logs |
| Binary and CLI | `__app__` | the same, called by path | Cargo package name (also the self dev-dependency), `cli/` |
| Installed links | `~/Applications/__App__.app`, `~/.local/bin/__app__` | never installed | `scripts/install.sh` |
| URL scheme | `__app__://` | `__app__-debug://` | both configs and `lib.rs` `LINK_SCHEME` (tested) |
| Socket and lock | `__app__.sock`, `__app__.lock` in the config dir | its own | `lib.rs`, `instance.rs`, `scripts/dev/js.sh` |
| Config dir | `~/Library/Application Support/<identifier>/` | its own | `lib.rs` `config_dir()` |
| Logs | `~/Library/Logs/<identifier>/` | its own | Tauri `app_log_dir` |
| Signing | `__APP___SIGN_IDENTITY`, else Apple Development, else `__App__ Local Signing` | same | `scripts/sign-app.sh` |
| Env vars | `__APP___SIGN_IDENTITY` | adds `__APP___WINDOW_FRAME`, `__APP___BACKGROUND`, `__APP___DEV_TERMINAL` | `dev.rs`, `scripts/dev/` |
| Dev store | — | `window.__app__` (`VITE_DEV_HOOKS=1`) | `src/main.tsx` |
| Data | the owner's | the demo seed | `src-tauri/src/test_support/` |
| Author, license | __AUTHOR__, MIT | | `Cargo.toml`, `LICENSE` |

## Network hosts

__FILL: "None: the app has no network code (tests check the dependency tree)." or a `Host | Why | Where` table.
A new host or listener needs an ADR and a row here.__

## Platform-specific code

- macOS on Apple Silicon only: the config path, Unix sockets, the overlay title bar, the Dock model,
  codesigning (`scripts/sign-app.sh`, `scripts/create-signing-cert.sh`).
- Dev scripts use zsh, Swift (`CGWindowList`) and `screencapture`.
- __FILL: objc2 modules, AppleScript, EventKit and anything else macOS-only, one line each.__

## Common changes

| Goal | Start here |
|---|---|
| A new command or shortcut | `src-tauri/src/bus/`, the menu table in `src-tauri/src/menu/`, `docs/ux.md` → Keys |
| A new setting | the `Settings` model in `src-tauri/src/store/settings/`, a page in `src/registry/settingsPages.ts` |
| A new Tauri command | the feature's `commands.rs`, `handlers.rs`, `src/api/index.ts`, `src/test/apiMock.ts` |
| A new CLI subcommand | `src-tauri/src/cli/`, `src-tauri/src/remote/` |
| A new color | a token in every palette under `src/styles/palettes/` |
| __FILL: app-specific recipes__ | |

## Conventions to keep

- Rust owns the logic; the page renders. IPC only in `api.ts` files; types generated with ts-rs.
- Small feature modules; split files over ~400 lines.
- No color literal outside the palettes; the native look of `ux.md`.
- Tests through public interfaces only; test code written and run by the agents.
- Debug is a separate app on demo data; nothing in the repo carries real data.
- Docs by file and symbol, never by line number; one ADR per decision, updated when it changes.
