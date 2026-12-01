# Testing and dev tooling

## Commands

Coding agents don't run these themselves. They hand test writing to the `write-ts-unit-test` and
`write-rust-unit-test` agents and runs to the `ci` agent (`.claude/agents/`), so test code and test output
stay out of the main context ([`.claude/rules/testing.md`](../.claude/rules/testing.md)).

| Command | Runs |
|---|---|
| `bun run test` | Vitest (`ui/`, `tests/`), then `cargo test --workspace` |
| `cargo test --workspace -- --ignored` | the slow `#[ignore]` tests on temp folders |
| `bun run lint` | `tsc --noEmit`, `eslint .`, `cargo clippy --workspace --lib -- -D warnings` |
| `cargo fmt --all` | Rust formatting (run before lint) |
| `bun run playground` | the component playground on <http://localhost:1430> |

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
  only boundary. `ui/src/test-setup.ts` stubs `ResizeObserver` and `matchMedia` and sets a Mac platform.
- Testing Library queries by role or text, `userEvent` for interactions.

## Rust tests

- `#[cfg(test)] mod tests` beside the code, named as behavior sentences, exact and table-driven assertions.
- Generic modules are tested with a small message type or host defined in the test module.
- Files only in `tempfile::tempdir()`.

## Repository checks

`tests/repo.test.ts` guards what no single module owns:

- the version is the same in `package.json`, `Cargo.toml`, `plugin.json` and `marketplace.json`;
- the marketplace's plugin entry points at a folder whose manifest has the same name, and every skill's
  `SKILL.md` names its folder;
- nothing in `ui/src` imports `@tauri-apps/*` or a path outside `ui/`;
- no tracked text file holds a path under a home folder (`/Users/<name>/`).

## Playground

`playground/` is a Vite page with one section per component, in light and dark, filled with made-up content.
It is where a component is built and clicked through before an app adopts it; it ships to no one.
