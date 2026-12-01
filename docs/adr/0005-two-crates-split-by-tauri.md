# 0005. Two crates, split by whether they need Tauri; no network

## Status

Accepted (2026-12-01). Changed 2026-12-01: tokio is allowed in `burrow-core`.

## Context

Much of the shared Rust code needs only the standard library and serde: poison-tolerant locks, atomic JSON
files, the error core, the no-network check. Other parts need Tauri: the IPC socket in an app, the navigation
guard, windows, the command bus. Tauri upgrades are the most likely reason for a breaking release. The apps
promise no network requests unless their own ADR allows them.

## Decision

- `crates/burrow-core`: no Tauri dependency. Compiles fast, tests without a window. It may depend on tokio
  (default features off, only the features a module uses, added with the first module that needs it): the
  JSON store's async update and the single-instance socket need a runtime and no Tauri type, and every app
  already has tokio through Tauri.
- `crates/burrow-tauri`: depends on `tauri = "2"` and `burrow-core`, added with its first module.
- Both live in one Cargo workspace (`Cargo.toml`), version from `workspace.package`, `publish = false`.
- Neither crate takes an HTTP client, server or socket library that reaches outside the machine. Generic
  parts are generic over what the app owns (the IPC message, the command host).

- Rejected: one crate with a `tauri` feature: feature unification makes it easy to pull Tauri into code that
  should not need it, and tests of the core would compile Tauri.
- Rejected: a third crate for what needs tokio but not Tauri: one more manifest, pin and release surface, and
  no consumer exists that wants `burrow-core` without tokio.
- Rejected: tokio behind a cargo feature of `burrow-core`: a second build to test, for the same missing
  consumer.
- Rejected: one crate per module: many manifests and versions for small modules.

## Consequences

A Tauri upgrade touches `burrow-tauri` only. Each app's own no-network test covers both crates as ordinary
dependencies.
