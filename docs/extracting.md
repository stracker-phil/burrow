# Extracting a module into Burrow

How a component, hook or Rust module moves from the apps into Burrow (ADR 0008). One module per step; the
step ends with a commit here and a commit in the reference app. Until the first release tag, step 4 is
skipped and the module is proven by its tests and the playground only (ADR 0011).

## 1. Pick the reference

The [roadmap](roadmap.md) candidate row names the copies in the apps and what holds them back. Take the most complete
copy as the base and list what the others do better (Hamster's checked-row start in menus, Launcher's paused
toast timer). For a module whose copies disagree on behavior, the open decision goes to the owner first and
is recorded in the catalog before any code moves (`record` mode).

## 2. Cut the app out

Find every place the module touches its app and turn it into an input
([`public-api.md`](../.claude/rules/public-api.md)):

| In the app | In Burrow |
|---|---|
| `useStore` (menu, toasts, confirmation) | module state behind exported functions, with a reset function (ADR 0009) |
| "is a menu or the palette open" checks | the overlay registry: `useOverlay`, `isTopOverlay` |
| other `useStore` reads | a prop or a callback |
| `useT()`, English literals | a `texts?: Partial<…Texts>` prop over English defaults (`ui/src/texts.ts`) |
| `api.*` calls | a callback the app passes |
| an app-only hook (Hamster's `useCoversPdf`) | the overlay registry, which the app reads with `useOverlays()` |
| the app's `AppError` in Rust | the module's own error type; the app converts it |
| the app's IPC enum, command host | a generic parameter or trait |

Export what another app would use as is, even while one app has it; one app's domain and quirks stay in it.

## 3. Move the code and its tests

- Code into `ui/src/<module>/` or `crates/<crate>/src/<module>.rs`; export it from the one door.
- The app's tests come along, rewritten against the public API by the `write-*-unit-test` agent; behaviors
  the other copies added get tests too.
- A UI module gets its section in `playground/main.tsx`.
- Its styles move with it into a `.css` file beside it, imported by `ui/src/styles/index.css`: BEM classes,
  no color, only tokens of the contract or of `metrics.css` and `motion.css` (ADR 0010). A token the contract
  lacks is added to `ui/src/styles/contract.ts` and `playground/palette.css` and noted under **Unreleased →
  Migration**, because every app's palette must then define it.
- Tests import from the public door (`../index`).

## 4. Adopt it in the reference app

In the same piece of work, the reference app replaces its copy with the Burrow version through a local path
([adopting.md](adopting.md) → Working on Burrow and an app at once), wraps it, and its tests and debug app
stay green. Only then is the module done.

## 5. Record it

- `CHANGELOG.md` → Unreleased: the new export.
- [ui.md](ui.md) or [crates.md](crates.md): what the export does and what an app passes.
- [roadmap.md](roadmap.md): the row goes; what an app checks when it adopts the module goes into
  [adoption-notes.md](adoption-notes.md) → Per module.
- [architecture.md](architecture.md) → Repository map, and the crate or package README.
- Propose to the owner pointing the catalog entry's **Reference** at the Burrow module
  ([`catalog.md`](../.claude/rules/catalog.md)).
- Release when the owner asks ([releasing.md](releasing.md)); the reference app then moves from the path to
  the tag. Other apps adopt it in their own sessions, from the changelog.
