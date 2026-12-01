# Testing

- Every change ships with unit tests for its observable behavior. Tests run green before every commit.
- Tests pin behavior, not internals, through the public API an app uses: what `ui/src/index.ts` exports,
  what a crate makes `pub`. A moved module brings its tests from the app (`docs/extracting.md`).
- Never test private helpers or irrelevant side effects (log output, call counts). No log assertions.
- Rust: `#[cfg(test)] mod tests` next to the code; slow tests on real files are `#[ignore]` integration tests
  on a temp folder (`tempfile`), in `crates/<crate>/tests/` or in the module. Tests never touch a real config
  dir or any app's data.
- UI: `*.test.tsx` next to the component; render it through a small harness the way an app would, with
  callbacks as the only boundary. Nothing Burrow owns is mocked.
- Repository checks (one version everywhere, the plugin and marketplace manifests, the package boundary, no
  home paths) live in `tests/`.
- Test data is made up ([demo-data.md](demo-data.md)).

## Delegation

Keep test code and test output out of the main context:

- **Writing tests:** spawn `write-ts-unit-test` (UI and `tests/`) or `write-rust-unit-test` (crates) with
  the code under test and the behaviors to cover. Never write test code inline. Independent writers can run
  in parallel.
- **Running tests, lint and format checks:** spawn the `ci` agent with the suite (and a filter while
  iterating). Never run `bun run test`, `vitest`, `cargo test`, `cargo clippy` or `bun run lint` in the main
  context.
- **Run unit tests and lint one after the other**, never at the same time: both build the workspace.
- **On failures:** send the `ci` lines back to the writer that owns the test (or fix the code under test),
  then run `ci` again.
