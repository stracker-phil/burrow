# 0007. Shared code knows no app; what differs comes in

## Status

Accepted (2026-12-01).

## Context

The copies in the apps are tied to their app in the same few ways: Modal, Popover and Menu read the app's
zustand store (`menu`, `paletteOpen`); Hamster's components read texts through `useT()` and register with its
native PDF view (`useCoversPdf`); others hard-code English; Rust copies name the app's IPC enum. Only Hamster
has a second UI language.

## Decision

Nothing in `ui/` or `crates/` imports an app's store, texts, API or names, and `ui/` imports no
`@tauri-apps/*`. What differs per app comes in:

- visible text as a `texts` prop (or single text props) with English defaults; Hamster passes German;
- app state and behavior as callbacks: "is another layer open", "an overlay opened or closed" (for Hamster's
  PDF view), "run this command", "show this error";
- in Rust, as generic parameters or traits the app implements.

State that only the component needs (the open menu, the toast slots) may live inside Burrow, behind
functions the package exports. Each app wraps a shared component once and passes its parts there.

- Rejected: an i18n library in Burrow: six apps are English-only, and Hamster already has its own catalogs.
- Rejected: a shared zustand store for the apps: it would make every app's state shape a Burrow contract.
- Rejected: copying a component per app with small edits: that is the drift this repository ends.

## Consequences

Components carry a few more props than an app-local copy. An app that adds a language later passes texts and
needs no Burrow change. Review checks the rule (`.claude/rules/public-api.md`, `review-code-cleanliness`).
