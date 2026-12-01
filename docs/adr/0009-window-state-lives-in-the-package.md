# 0009. State a window shares lives in the package, behind functions

## Status

Accepted (2026-12-01).

## Context

In the apps, the open menu, the toasts and the open confirmation are fields of the app's zustand store, and
Modal, Popover and the palette read `store.menu` or `paletteOpen` to decide who answers Escape. About 36
places open a menu imperatively, many outside React. ADR 0007 forbids the app's store in shared code and
allows state "that only the component needs" inside Burrow. Hamster also needs to know every overlay's box
to cut it out of its native PDF view.

## Decision

- The open menu, the toasts and the open confirmation are module state in `@burrow/ui`, changed through
  exported functions (`openMenu`, `closeMenu`, `toast`, `dismissToast`, `confirm`) and shown by one host per
  window (`MenuHost`, `Toasts`, `ConfirmHost`).
- Every overlay registers in one registry (`useOverlay(kind, ref)`: `sheet`, `popover`, `float`). Escape and
  outside presses act only on the topmost overlay that takes keys (`isTopOverlay`); an app's own overlays
  register the same way; `useOverlays()` gives an app the open overlays and their elements.
- Each piece of state has a reset function for an app's test setup.

- Rejected: props and callbacks for all of it ("is a menu open", "an overlay opened"): every opener and
  every sheet would thread them, and each app would rebuild the layering rules.
- Rejected: a zustand store exported by Burrow: it would add a dependency and make a store shape the contract.

## Consequences

A window is one JavaScript context, so each window has its own menu and toasts, as before. The package must
resolve to one copy in an app, or the state splits and menus silently do not open. App tests that used to
reset the app's store now also reset the package's state ([adopting.md](../adopting.md)).
