---
description: Shared code knows no app and its exports are a contract
paths:
  - "ui/**"
  - "crates/**"
---

# The public API

Every app pins a Burrow tag and builds against what it exports (ADR 0006, ADR 0007).

- **Know no app.** No import of an app's store, texts, `api` module or names; no `@tauri-apps/*` in `ui/`. What
  differs per app comes in:
  - visible text as props with English defaults (Hamster passes German);
  - "run this command", "write this to the log", "open the log folder" as callbacks;
  - in Rust, as a generic parameter or a trait the app implements (the IPC message, the command host).
- **One door.** `ui/src/index.ts` and each crate's `lib.rs` list what an app may use. Everything else is
  internal and free to change.
- **Breaking is deliberate.** Renaming, removing or retyping an export, or changing what a component does with
  the same props, is a breaking change: note it under **Unreleased → Migration** in `CHANGELOG.md` with the
  steps an app takes. A new optional prop or a new export is not breaking.
- **Reusable surface.** Export what another app of the family would use as is, even while one app has it (a
  date field beside the time field): an app that does not find it in Burrow builds its own, incompatible copy.
  What carries one app's domain, data shape or layout quirk stays in that app.
- **Styles** hold no color: they read the palette tokens of `ui/src/styles/contract.ts` and Burrow's metric
  and motion tokens. Class names are BEM, state is an attribute (ADR 0010). A new palette token is a breaking
  change: every app's palette must define it.
- **Texts** come in as `texts?: Partial<…Texts>` over English defaults, read on every render.
- **Window state** (the open menu, toasts, overlays) is module state behind exported functions with a reset
  function for tests (ADR 0009); never an app's store.
- **Described.** Every export has its row in [docs/ui.md](../../docs/ui.md) or
  [docs/crates.md](../../docs/crates.md).
