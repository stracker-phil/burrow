# Testing and dev tooling

## Commands

Coding agents don't run these themselves. They hand test writing to the `write-ts-unit-test` and
`write-rust-unit-test` agents and runs to the `ci` agent (`.claude/agents/`), so test code and test output
stay out of the main context ([`.claude/rules/testing.md`](../.claude/rules/testing.md)).

| Command | Runs |
|---|---|
| `bun run test` | Vitest UI tests (`test:ui`), then the Rust tests (`test:rust`) |
| `cargo test --manifest-path src-tauri/Cargo.toml -- --ignored` | the slow `#[ignore]` tests on temp folders (the app's store in a temp folder); the `ci` agent's integration suite |
| `bun run lint` | regenerates the IPC types and fails when `src/api/types.gen.ts` changed, then `tsc --noEmit`, `eslint .` and `cargo clippy --lib --bins -- -D warnings` (production code only) |
| `cargo fmt --manifest-path src-tauri/Cargo.toml` | Rust formatting (run before lint) |

Unit tests and lint never run at the same time: both regenerate `src/api/types.gen.ts`.

## Agents

| Agent | Does |
|---|---|
| `write-rust-unit-test` | writes Rust unit tests (`mod tests`) and integration tests; never runs them |
| `write-ts-unit-test` | writes Vitest tests next to components, mocking only `src/api`; never runs them |
| `ci` | runs one suite and replies with a pass/fail summary |
| `review-code-cleanliness` | reviews a changed file for structure, comment noise, boundaries and over-engineering |

The `ship-step` skill chains cleanup, review, `cargo fmt`, `ci`, build, launch and commit at the end of every
step.

## Rust

- **Unit tests** sit next to the code in `#[cfg(test)] mod tests`, named as behavior sentences, with exact
  and table-driven assertions.
- **Helpers** live in `src-tauri/src/test_support/`: `temp_config_dir`, builders, fakes and the demo seed,
  compiled under `cfg(any(test, feature = "test-util", debug_assertions))` ({{adr:test-doubles-behind-test-util}}).
- **Contracts:** `lib.rs` tests compare `APP_NAME`, `IDENTIFIER` and `LINK_SCHEME` with both Tauri configs and
  keep the version equal in `Cargo.toml`, `tauri.conf.json` and `package.json`; each `#[ts(export)]` type has
  an `export_bindings_*` test (`bun run types`).
- __FILL: performance tests (`tests/performance.rs`, ignored) once there is data worth timing.__

## Frontend

- `*.test.ts(x)` next to their code; `src/test-setup.ts` stubs `ResizeObserver`, `matchMedia` and the
  clipboard, and pretends to be a Mac (`Mod` is ⌘).
- Only `src/api` is mocked, with `createApiMock()` (`src/test/apiMock.ts`); fixtures in `src/test/`.
- Testing Library queries by role or text, `userEvent` for interactions.
- Guards: `src/test/boundary.test.ts` (Tauri imports only in `api.ts` files), `src/styles/colors.test.ts`
  (no color literal outside the palettes, matching palettes), `src/styles/contrast.test.ts`.

## Demo data

The debug app, the tests and the README screenshots share one made-up data set in
`src-tauri/src/test_support/` ({{adr:debug-build-on-demo-data}}, [`demo-data.md`](../.claude/rules/demo-data.md)).
The debug app seeds it on its first launch with an empty data folder; `__app__ dev seed --yes` (the debug
binary) starts over. __FILL: the fakes for outside sources and their env switches.__

## Driving the app

The dev scripts work without stealing focus. They are macOS-only (zsh, Swift, `screencapture`, `python3`).

| Script | Does |
|---|---|
| `bun run build:app` | builds `src-tauri/target/debug/bundle/macos/__App__ (Debug).app` (`tauri.debug.conf.json`, `VITE_DEV_HOOKS=1`) |
| `scripts/dev/launch.sh [args]` | signs and restarts the debug app next to the terminal without focus; refuses a bundle older than the code |
| `scripts/dev/js.sh '<js>'` | runs JavaScript in the debug app over its socket (`@<label>` on the first line targets another window) |
| `scripts/dev/screenshot.sh <png> [--overlay]` | captures the debug window, also on another Space; never the release app |
| `scripts/dev/e2e.sh` | clicks controls twice and fails when the panel, toolbar, first row or the control moved |
| `scripts/stop-app.sh <path to the CLI>` | quits the release or debug app the path names and waits until it is gone; whoever launched the debug app for a check runs it when done |

## Signing

`scripts/sign-app.sh` signs with `__APP___SIGN_IDENTITY`, else an Apple Development certificate, else the
`__App__ Local Signing` certificate from `scripts/create-signing-cert.sh`, else ad hoc ({{adr:signing}}), with
the hardened runtime ({{adr:hardened-runtime}}).
