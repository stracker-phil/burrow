# __App__

__FILL: one paragraph: what the app does for the owner and what it does not do. Where the spec, mockup and
step plan live (`docs/plan/`, gitignored); build only what the current step asks for.__

__App__ is part of the owner's family of macOS apps and inherits its architecture, process and look from the
family catalog (the user-level `app-blueprint` skill). The sibling apps (leave out this app's own entry):

- **Taskboard** (`../taskboard`): the newest decisions, scripts and process
- **Daybook** (`../daybook`): the command bus, extra windows, the menu bar
- **TimeTracker** (`../timetracker`): SQLite with sqlx, undo, seeds, MCP
- **DataBee** (`../databee`): plugins and ports, the read-only checks
- **Launcher** (`../project-launcher`): the Settings search, Settings → Shortcuts, the process helper
- **Hamster** (`../hamster`): one SQLite file with a journal, profiles, the in-flight guard
- **Claude Manager** (`../claude-manager`): reading outside folders safely, plans applied by id

Read them; never write to them. __App__ differs only where its job differs; each deviation has an ADR.

## Rules

- Every session or step ends in a commit, so it can be reverted. Commit each finished part of a step as soon as
  it is green, not only at the end.
- Never push. Only commit locally.
- Write unit tests for every change and run them (through the `ci` agent) before every commit; tests and
  lint must be green.
- Tests pin behavior, not internals: public interfaces only, no log assertions, no call counts.
- Refactor continuously: when a file grows large (over ~400 lines of production code) or complex, simplify it
  and split it into focused modules in the same step, without asking.
- Keep modules small, isolated and replaceable ({{adr:small-feature-modules}}): by feature, pure cores, a
  trait only where a second implementation exists today. No speculative abstractions.
- Demo data only: code, docs, tests, commits and screenshots never contain the owner's real data
  (`.claude/rules/demo-data.md`). The debug build runs on its own data folder with the demo seed.
- UI changes follow `docs/ux.md` and `.claude/rules/stable-controls.md`.
- New code follows `.claude/rules/robustness.md` (threads, files, outside content, the page): the rules the
  family's reviews produced.
- The implementation plan lives in `docs/plan/` (gitignored). Work one step per session; set its status from
  PENDING to DONE when it is committed.
- Changes to the family catalog go through the owner (`app-blueprint`, mode `record`); never edit it from here.

## Docs
Technical docs live in `docs/` (index: `docs/README.md`). Read `docs/architecture.md` and the page of the
layer you change before changing it; `docs/ux.md` is the design language; `docs/adapting.md` lists everything
macOS- or name-specific. Decisions are in `docs/adr/` (never edited once accepted; a new record supersedes).
Update the affected docs page in the same commit when behavior, commands, files or extension points change.
Document by file and symbol, never by line number.

## Stack
- Rust backend in `src-tauri/` (rustup stable, edition 2024; Homebrew rustup is keg-only:
  `/opt/homebrew/opt/rustup/bin`)
- Tauri 2 + React 19 + TypeScript in `src/`, bun as package manager, zustand, lucide-react, Vitest
- macOS, Apple Silicon only

## Architecture
- Rust owns all logic; React only renders ({{adr:rust-owns-the-logic}}). Only `api.ts` files call
  `invoke`/`listen` ({{adr:ipc-in-api-files}}).
- Errors cross the boundary as `{ kind, message }` ({{adr:errors-as-kinds}}). IPC types are generated with
  ts-rs ({{adr:generated-ipc-types}}).
- Commands live in a Rust bus; menus, shortcuts, palette, CLI and links run them by id
  ({{adr:commands-in-rust}}).
- The CLI is the same binary and asks the running app over a Unix socket ({{adr:cli-asks-the-running-app}}).
- No color literal outside `src/styles/palettes/` ({{adr:color-palettes}}); the look is native
  ({{adr:native-look}}, `docs/ux.md`).
- Debug builds: `__App__ (Debug)`, `__BUNDLE_PREFIX__.__app__.debug`, own data and socket, demo seed, dev
  hooks; never installed ({{adr:debug-build-on-demo-data}}).
- __FILL: one line per chosen option: storage, reads, appearance, network policy, Dock or menu-bar app.__
- Repository map: `docs/architecture.md`.

## Commands
Test, lint and format-check commands run through the `ci` agent, never in the main context.
- `bun run test`: Vitest and Rust unit tests
- `bun run lint`: IPC types drift check, tsc, ESLint and clippy on production code (warnings are errors)
- `bun run release major|minor|patch`: bumps the version, builds the signed release `.app`, installs
  it (`scripts/install.sh`), commits "Release X.Y.Z", tags it and cleans the build folder (`scripts/release.sh`,
  `scripts/clean-build.sh`, {{adr:release-versions}}); major only with the owner's approval
- `bun run build:app` + `scripts/dev/launch.sh`: debug build, restarted next to the terminal without stealing focus
- `scripts/stop-app.sh <debug CLI path>`: whoever launches the debug app for a check quits it when done
- `scripts/dev/js.sh` / `scripts/dev/screenshot.sh`: drive (store: `window.__app__`) and capture the running
  debug window in the background; `scripts/dev/e2e.sh` checks that nothing jumps
- Signing prefers an Apple Development certificate (Xcode, free Apple ID; {{adr:signing}}); without one,
  `scripts/create-signing-cert.sh` (once per Mac) makes the local fallback that keeps privacy grants

## Workflow
Finish every step with the `ship-step` skill. Rules in `.claude/rules/`; `testing.md` says which agents in
`.claude/agents/` write and run tests.
