# 0005. Two crates, split by whether they need Tauri; no network

## Status

Accepted (2026-12-01).

## Context

Much of the shared Rust code needs only the standard library and serde: poison-tolerant locks, atomic JSON
files, the error core, the no-network check. Other parts need Tauri: the IPC socket in an app, the navigation
guard, windows, the command bus. Tauri upgrades are the most likely reason for a breaking release. The apps
promise no network requests unless their own ADR allows them.

## Decision

- `crates/burrow-core`: no Tauri dependency. Compiles fast, tests without a window.
- `crates/burrow-tauri`: depends on `tauri = "2"` and `burrow-core`, added with its first module.
- Both live in one Cargo workspace (`Cargo.toml`), version from `workspace.package`, `publish = false`.
- Neither crate takes an HTTP client, server or socket library that reaches outside the machine. Generic
  parts are generic over what the app owns (the IPC message, the command host).

- Rejected: one crate with a `tauri` feature: feature unification makes it easy to pull Tauri into code that
  should not need it, and tests of the core would compile Tauri.
- Rejected: one crate per module: many manifests and versions for small modules.

## Consequences

A Tauri upgrade touches `burrow-tauri` only. Each app's own no-network test covers both crates as ordinary
dependencies.
