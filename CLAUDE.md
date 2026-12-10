# Burrow

The shared ground of the owner's family of macOS apps: the Claude Code plugin with the family's blueprint
skill, decision catalog and templates (`plugin/`), the `@burrow/ui` React package (`ui/`) and the Rust
crates `burrow-core` and `burrow-tauri` (`crates/`). Apps take the plugin from the marketplace in
`.claude-plugin/` and the code by a pinned release tag (ADR 0002). Burrow is not an app: it has no window, no
data and no build artifact of its own.

## Setting up a new app

When the owner asks to set up, initialize or start a new app (with Burrow, or of the family), follow
`docs/new-app.md`: the blueprint's `new` mode from `plugin/skills/app-blueprint/references/new-app.md` plus
Burrow's additions. All writes go to the new app's folder; this repository stays unchanged.

## The plugin's scope

The marketplace is registered once per Mac (`claude plugin marketplace add ~/Coding/Personal/burrow`); the
plugin is enabled per app at project scope (`claude plugin install burrow@burrow --scope project`, committed
in the app's `.claude/settings.json`), never at user scope. It loads in place from this checkout, so an edit
under `plugin/` is live in every app's next session, drafts included.

## The apps

The apps it serves (read them for reference code; never write to them from here):

- **Taskboard** (`../taskboard`): the newest decisions, scripts and process
- **Daybook** (`../daybook`): the command bus, extra windows, the menu bar
- **TimeTracker** (`../timetracker`): SQLite with sqlx, undo, seeds, MCP
- **DataBee** (`../databee`): plugins and ports, the read-only checks
- **Launcher** (`../project-launcher`): the Settings search, Settings → Shortcuts, the process helper
- **Hamster** (`../hamster`): one SQLite file with a journal, profiles, the in-flight guard
- **Claude Manager** (`../claude-manager`): reading outside folders safely, plans applied by id

## Rules

- Every step ends in a commit, so it can be reverted. Commit each finished part as soon as it is green.
- Never push. Only commit locally.
- Write unit tests for every change and run them (through the `ci` agent) before every commit; tests and
  lint must be green.
- Tests pin behavior, not internals: public interfaces only, no log assertions, no call counts.
- **The catalog changes on Burrow's recommendation** (`.claude/rules/catalog.md`): a Burrow session edits
  `plugin/skills/app-blueprint/` without asking, logs each change and reports it afterwards; the owner is no
  approval step. Edit it here, in the repository, never in the installed plugin's cache.
- **Shared code knows no app** (ADR 0007): no app's store, texts, API or names in `ui/` or `crates/`; what
  differs per app comes in as props, callbacks or trait implementations (`.claude/rules/public-api.md`).
- **Code moves in from an app, not the other way** (ADR 0008, `docs/extracting.md`): a module enters Burrow
  after it works in an app, keeps its tests, and one app adopts it in the same piece of work. Until the
  first release tag, Burrow is filled first and no app changes (ADR 0011).
- The public API is a contract: a change that breaks an app is a minor bump in 0.x with a migration note in
  `CHANGELOG.md` (ADR 0006, `docs/releasing.md`).
- Refactor continuously: files over ~400 lines of production code get split into focused modules.
- Keep modules small, isolated and replaceable: pure cores, a trait only where a second implementation
  exists today. No speculative abstractions, but no waiting for a second app either: what works in one app and another app
  would use as is moves in, so the next app finds it instead of building its own.
- Demo data only (`.claude/rules/demo-data.md`). No path under the owner's home, no real names beyond the
  author line, no tokens.
- UI components follow the family design language (`plugin/skills/app-blueprint/references/ux.md`) and
  `.claude/rules/stable-controls.md`. Shared CSS holds no color and reads the token contract; classes are
  BEM (ADR 0010). State a window shares is module state behind exported functions (ADR 0009).
- No network: the crates take no HTTP client, the UI package fetches nothing (ADR 0005).

## Docs

Technical docs live in `docs/` (index: `docs/README.md`). Read `docs/architecture.md` before changing
anything, `docs/extracting.md` before moving code in, `docs/adopting.md` for what an app sees. `docs/ui.md`
and `docs/crates.md` list every export: a new or changed export is described there in the same commit. Decisions
are in `docs/adr/` (one record per decision, updated when it changes). Burrow's ADRs are about Burrow
itself; the family's app decisions stay in the catalog. Update the affected docs page in the same commit.
Document by file and symbol, never by line number.

## Stack

- TypeScript + React 19 in `ui/`, shipped as source; bun, Vitest, ESLint (ADR 0004)
- Rust workspace in `crates/` (rustup stable, edition 2024; Homebrew rustup is keg-only:
  `/opt/homebrew/opt/rustup/bin`)
- macOS, Apple Silicon only, like the apps

## Commands

Test, lint and format-check commands run through the `ci` agent, never in the main context.
- `bun run test`: Vitest (`ui/`, `tests/`) and `cargo test --workspace`
- `bun run lint`: tsc, ESLint and clippy (warnings are errors)
- `cargo fmt --all`: Rust formatting, before lint
- `bun run playground`: the component playground on <http://localhost:1430>
- `bun run check:playground`: every playground control clicked twice in headless Chrome; lists what moved
- `scripts/release.sh major|minor|patch`: checks the changelog, sets one version everywhere, commits
  "Release X.Y.Z" and tags `vX.Y.Z` (ADR 0006); never pushes

## Workflow

Finish every step with the `ship-step` skill. Rules in `.claude/rules/`; `testing.md` says which agents in
`.claude/agents/` write and run tests.
