# Architecture

Burrow holds what the family's apps share, in three products with one version: a Claude Code plugin for the
agents, a React package for the pages and two Rust crates for the backends (ADR 0001).

## The three products

| Product | Path | Reaches an app through | Updates |
|---|---|---|---|
| Plugin `burrow` | `plugin/` | the marketplace in `.claude-plugin/`, registered once per Mac; the plugin enabled per app at project scope (`.claude/settings.json`) | loads in place from the checkout: every app sees the newest catalog at its next session |
| `@burrow/ui` | `ui/`, the root `package.json` | `"@burrow/ui": "github:stracker-phil/burrow#vX.Y.Z"` | per app, by changing the tag |
| `burrow-core`, `burrow-tauri` | `crates/` | `{ git = "https://github.com/stracker-phil/burrow", tag = "vX.Y.Z" }` | per app, by changing the tag |

The plugin is knowledge and process; it never ends up in an app's build. The package and the crates are code;
an app pins the version it was tested with, so a release never changes an app that did not ask for it
(ADR 0002, ADR 0006). No product is a submodule.

## Design rules

1. **Shared code knows no app** (ADR 0007). Nothing in `ui/` or `crates/` imports an app's store, texts,
   API or names. Per-app parts come in as props with English defaults, callbacks, generic parameters or
   traits the app implements.
2. **One door per product.** `ui/src/index.ts` and each crate's `lib.rs` are the public API; everything else
   is internal ([`public-api.md`](../.claude/rules/public-api.md)).
3. **Code moves in from a working app** (ADR 0008, [extracting.md](extracting.md)). Nothing is designed here
   first and adopted later; the reference app adopts the Burrow version in the same piece of work.
4. **Source, not builds** (ADR 0004). The UI package ships TypeScript and CSS; the apps compile it. There is
   no `dist/` to keep in step.
5. **No Tauri in `burrow-core`, no network anywhere** (ADR 0005). `burrow-tauri` holds what needs Tauri.
6. **The catalog changes only with the owner's consent** (ADR 0003, [`catalog.md`](../.claude/rules/catalog.md)).
7. **The family design language holds** (`plugin/skills/app-blueprint/references/ux.md`): native look,
   tokens instead of colors, stable controls.
8. **Small modules.** Files under ~400 lines of production code; a trait only where two implementations
   exist today.

## How an app uses a component

An app wraps each shared component once, in its own folder, and passes what is its own: its texts (for
Hamster through `useT()`), its "is a layer open" check, its toast function, its command runner. Pages use
the app's wrapper, so a later change in Burrow touches one file per app. [adopting.md](adopting.md) shows the
shape.

## Repository map

| Path | Holds |
|---|---|
| `.claude-plugin/marketplace.json` | The marketplace: one plugin, `burrow`, from `./plugin` |
| `plugin/.claude-plugin/plugin.json` | The plugin manifest |
| `plugin/skills/app-blueprint/` | The blueprint skill: `SKILL.md`, `references/` (catalog, ux, hardening, apps, procedures), `templates/` |
| `ui/src/index.ts` | The public API of `@burrow/ui` |
| `ui/src/test-setup.ts` | The Vitest setup for the package's tests |
| `crates/burrow-core/` | Infrastructure without Tauri: `lock`, `fs`, `json_file`, `log_text`, `test_util` (feature `test-util`) |
| `crates/burrow-tauri/` | Infrastructure on Tauri 2 |
| `playground/` | A Vite page that shows every component, for building and checking them |
| `tests/` | Repository checks: one version, manifests, package boundary, no home paths |
| `scripts/release.sh` | Sets the version everywhere, closes the changelog entry, commits and tags |
| `.claude/` | Burrow's own agents, rules and skills (a copy of the family process, adapted) |

Setting up a new app on Burrow: [new-app.md](new-app.md).

## Platform

macOS on Apple Silicon only, like the apps.
