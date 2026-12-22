# Testing and dev tooling

## Commands

Coding agents don't run these themselves. They hand test writing to the `write-ts-unit-test` and
`write-rust-unit-test` agents and runs to the `ci` agent (`.claude/agents/`), so test code and test output
stay out of the main context ([`.claude/rules/testing.md`](../.claude/rules/testing.md)).

| Command | Runs |
|---|---|
| `bun run test` | Vitest (`ui/`, `tests/`), then `cargo test --workspace --all-features` |
| `cargo test --workspace --all-features -- --ignored` | the slow `#[ignore]` tests on temp folders |
| `bun run lint` | `tsc --noEmit`, `eslint .`, `cargo clippy --workspace --lib --all-features -- -D warnings` |
| `cargo fmt --all` | Rust formatting (run before lint) |
| `bun run playground` | the component playground on <http://localhost:1430> |
| `bun run check:playground [folder]` | clicks every control twice in headless Chrome, in both schemes, and lists what moved beside it |

## Agents

| Agent | Does |
|---|---|
| `write-ts-unit-test` | writes Vitest tests for `ui/` and `tests/`; never runs them |
| `write-rust-unit-test` | writes Rust unit and integration tests for the crates; never runs them |
| `ci` | runs one suite and replies with a pass/fail summary |
| `review-code-cleanliness` | reviews a changed file for structure, comment noise, boundaries and over-engineering |

The `ship-step` skill chains cleanup, review, the public-API check, `cargo fmt`, `ci`, the playground and the
commit.

## UI tests

- `*.test.tsx` next to the component, rendered through a harness the way an app uses it; callbacks are the
  only boundary. `ui/src/test-setup.ts` stubs `ResizeObserver` and `matchMedia`, sets a Mac platform, calls
  `resetWindowState()` after each test and renders every test under StrictMode
  (`configure({ reactStrictMode: true })`), as the apps run, so an effect that breaks when React runs it
  twice fails here first. A test counts what happened, never how many times an effect ran.
- Testing Library queries by role or text, `userEvent` for interactions.
- Tests import from the public door (`../index`), never from a module file.

## Rust tests

- `#[cfg(test)] mod tests` beside the code, named as behavior sentences, exact and table-driven assertions.
- Generic modules are tested with a small message type or host defined in the test module.
- Files only in `tempfile::tempdir()`.

## Repository checks

`tests/repo.test.ts` guards what no single module owns:

- the version is the same in `package.json`, `Cargo.toml`, `Cargo.lock`, `plugin.json` and `marketplace.json`,
  and the newest release heading in `CHANGELOG.md` names it;
- the marketplace's plugin entry points at a folder whose manifest has the same name, and every skill's
  `SKILL.md` names its folder;
- nothing in `ui/src` imports `@tauri-apps/*` or a path outside `ui/`;
- `ui/src` imports each lucide icon by its subpath, and `package.json` marks only stylesheets as having side
  effects;
- no tracked text file holds a path under a home folder (`/Users/<name>`).

`tests/styles.test.ts` guards the shared stylesheets (ADR 0010):

- no color literal in `ui/src/**/*.css` (hex, a color function, a named color), and no hex value or color
  function in a component's inline style or the editor theme;
- every token a stylesheet reads is in `PALETTE_TOKENS` or defined in the package; no stylesheet defines a
  palette token;
- `playground/palette.css` defines every palette token for both schemes;
- `ui/src/styles/index.css` imports every stylesheet under `ui/src`, a component's own included;
- no class modifier names a state (`--active`, `--open`, `--disabled`, …) and no bare class names a window
  or motion state: state is an attribute;
- a hover rule sets color, opacity or visibility, never size or place;
- every entry of `PALETTE_TOKENS` is read by some shared stylesheet, and none is listed twice.

`tests/surface.test.ts` holds every export of the four doors to a test that names it, and every component
and motion hook to the playground: the playground draws it, or a component the playground draws draws it, so
`check:playground` clicks and hovers it.

`tests/window-state.test.ts` finds every module under `ui/src` that keeps module state and checks that
`resetWindowState` (`@burrow/ui/testing`) resets it. `tests/keys-fixture.test.ts` checks the shared table of
bindings, `tests/fixtures/keys.json`, against the page's key functions; the crates' tests read the same table.

`tests/exports.test.ts` resolves every entry point of the package's `exports` map. `tests/docs.test.ts` finds
every name the entry points export in `docs/ui.md` and every relative link under `docs/` on disk.
`tests/drift.test.ts` and `tests/unused-commands.test.ts` pin the blueprint's align scripts, and
`tests/playground-check.test.ts` the playground check's comparison. `bun run check:playground` hovers every
control as well as clicking it twice, and lists what moved on hover apart from what moved on a click.

`crates/burrow-core/tests/no_network.rs` holds both crates to "no network" (ADR 0005) with the helper the apps
use ([crates.md](crates.md)).

## Playground

`playground/` is a Vite page with one section per component, filled with made-up content; the "Dark scheme"
button switches its palette (`playground/palette.css`, the only file in the repository that may hold a color
literal). It is where a component is built and clicked through before an app adopts it; it ships to no one.
A new component adds its section under `playground/` (in `main.tsx` or a file it imports) and, for a new stylesheet, its `@import` to
`ui/src/styles/index.css`.

`bun run check:playground` (`playground/check/`) drives the page in headless Chrome over its DevTools port: it
clicks every control in a section twice, closes what opened with Escape, and lists each control whose box
changed beside the clicked one (scrolling taken out), the controls a click replaced, and the console errors.
It starts the playground when it isn't running and saves a screenshot per opened overlay and per scheme.
Expected entries are the error-boundary demo and a field replacing its text; anything else is a
stable-controls break. Chrome is taken from `/Applications` or `$CHROME`.
