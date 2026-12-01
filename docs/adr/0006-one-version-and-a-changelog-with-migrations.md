# 0006. One version, git tags and a changelog with migration steps

## Status

Accepted (2026-12-01).

## Context

Three products ship from one repository, and seven apps upgrade on their own schedules, usually through an
agent working in that app. The agent needs to know exactly what changed and what to do about it.

## Decision

- One semantic version for the plugin, the package and both crates, tagged `vX.Y.Z`. It is written in
  `package.json`, `Cargo.toml`, `plugin/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`;
  `tests/repo.test.ts` keeps them equal.
- During 0.x a minor bump may break; a patch never does. From 1.0, breaking needs a major and the owner's
  approval.
- `CHANGELOG.md` collects every change under **Unreleased**; a breaking change lists the steps an app takes
  under **Migration**.
- `scripts/release.sh` sets the version, closes the changelog entry, commits "Release X.Y.Z" and tags. It
  never pushes, and runs only when the owner asks.
- The public API is what `ui/src/index.ts` and each crate's `lib.rs` export; nothing else is covered.

- Rejected: a version per product: an app would match three numbers by hand.
- Rejected: following the main branch without tags: no reproducible builds (ADR 0002).

## Consequences

A plugin-only change still bumps the code's version; the changelog says which part changed. Migration notes
cost a few lines per breaking change and save each app from reading Burrow's diff.
