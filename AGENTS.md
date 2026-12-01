# AGENTS.md

Instructions for a coding agent that clones, builds or uses Burrow. Humans: see [README.md](README.md).

Burrow is one developer's toolkit for a family of personal macOS apps, published as source. There are no
package-registry releases and no support. It is used from those apps by git tag.

## Repository facts

- Three products in one repository ([docs/architecture.md](docs/architecture.md)):
  - `plugin/`: a Claude Code plugin (skill, catalog, templates), published by `.claude-plugin/marketplace.json`.
  - `ui/`: the `@burrow/ui` package. The repository root's `package.json` is that package; it ships
    TypeScript source, no build output.
  - `crates/`: a Cargo workspace with `burrow-core` and `burrow-tauri`.
- One version for all three, kept equal by `tests/repo.test.ts`.
- [CLAUDE.md](CLAUDE.md) and [.claude/rules/](.claude/rules/) are the maintainer's conventions. Follow them
  in this repo; in a fork, keep what serves you.

## Prerequisites (macOS)

| Tool | Check | Notes |
|---|---|---|
| rustup, stable toolchain | `rustup show` | `rust-toolchain.toml` pins `stable` with rustfmt and clippy. A Homebrew rustup is keg-only: put `/opt/homebrew/opt/rustup/bin` on `PATH` |
| bun | `bun --version` | |

## Verify

| Command | Expect |
|---|---|
| `bun install` | installs the dev dependencies |
| `bun run test` | Vitest and Rust tests pass |
| `bun run lint` | exits 0: `tsc`, ESLint, `clippy -D warnings` |
| `cargo fmt --all --check` | no differences |

## Set up a new app

[docs/new-app.md](docs/new-app.md): the blueprint's new mode plus Burrow's additions. All writes go to the new
app's folder.

## Use from an app

[docs/adopting.md](docs/adopting.md): the plugin enabled at project scope, the dependency lines, styles,
hosts and test setup, upgrading to a new tag. Every export: [docs/ui.md](docs/ui.md) and
[docs/crates.md](docs/crates.md).

## Change Burrow

Read [docs/architecture.md](docs/architecture.md), then [docs/extracting.md](docs/extracting.md). A change is
done when its tests and lint are green, its export is described in `docs/ui.md` or `docs/crates.md`, and
`CHANGELOG.md` has its line under **Unreleased**.
