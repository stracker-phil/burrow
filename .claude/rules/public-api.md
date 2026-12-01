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
  - "is another layer open", "an overlay is showing", "run this command" as callbacks;
  - in Rust, as a generic parameter or a trait the app implements (the IPC message, the command host).
- **One door.** `ui/src/index.ts` and each crate's `lib.rs` list what an app may use. Everything else is
  internal and free to change.
- **Breaking is deliberate.** Renaming, removing or retyping an export, or changing what a component does with
  the same props, is a breaking change: note it under **Unreleased → Migration** in `CHANGELOG.md` with the
  steps an app takes. A new optional prop or a new export is not breaking.
- **Small surface.** Export what two apps use today; a prop or option with one caller in one app stays in that
  app.
- **Styles** use the family tokens as CSS custom properties, never a color literal; class names follow the
  convention the token decision records ([docs/roadmap.md](../../docs/roadmap.md) → Open decisions).
