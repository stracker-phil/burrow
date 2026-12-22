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
6. **The catalog changes on Burrow's recommendation, logged and reported afterwards** (ADR 0003, [`catalog.md`](../.claude/rules/catalog.md)).
7. **The family design language holds** (`plugin/skills/app-blueprint/references/ux.md`): native look,
   tokens instead of colors, stable controls.
8. **Small modules.** Files under ~400 lines of production code; a trait only where two implementations
   exist today.

## How an app uses a component

Each window mounts the package's hosts once, through `WindowRoot` (`MenuHost`, `Toasts`, `ConfirmHost`, `PromptHost`, `TooltipHost`); the open
menu, the toasts, the open question and the overlay registry are state inside the package, reached through
exported functions (`openMenu`, `toast`, `confirm`), not through the app's store (ADR 0009). What an app adds
to a shared piece (its texts, for Hamster through `useT()`; its log; its error type) goes into one wrapper in
the app, so a later change in Burrow touches one file per app. The app's palettes give the colors: shared CSS
reads a fixed list of tokens and defines none of them (ADR 0010). [adopting.md](adopting.md) shows the shape,
[ui.md](ui.md) and [crates.md](crates.md) list every export.

## Repository map

| Path | Holds |
|---|---|
| `.claude-plugin/marketplace.json` | The marketplace: one plugin, `burrow`, from `./plugin` |
| `plugin/.claude-plugin/plugin.json` | The plugin manifest |
| `plugin/skills/app-blueprint/` | The blueprint skill: `SKILL.md`, `references/` (catalog, ux, hardening, apps, procedures), `templates/`, `scripts/` (the align checks) |
| `plugin/skills/clean-up-code/` | The skill every app (and Burrow, through a link in `.claude/skills/clean-up-code/`) runs before a commit |
| `plugin/skills/change-requests/` | The skill an app session uses for the owner's list of changes and bug reports |
| `ui/src/index.ts` | The public API of `@burrow/ui` ([ui.md](ui.md)) |
| `ui/src/<folder>/` | One folder per component or hook family, with its tests and its CSS: `accent`, `alert`, `commands`, `error`, `form`, `format`, `hooks`, `inline`, `keys`, `launch`, `list`, `menu`, `modal`, `motion`, `overlay`, `palette`, `panel`, `popover`, `radio`, `rank`, `requests`, `search`, `segmented`, `settings`, `shortcuts`, `sidebar`, `splitter`, `theme`, `time`, `toasts`, `tooltip`, `usage`, `views`, `window` |
| `ui/src/query/` | The TanStack Query helpers, exported as `@burrow/ui/query` and never from `index.ts` |
| `ui/src/markdown/` | The Markdown editor on CodeMirror 6, exported as `@burrow/ui/markdown` and never from `index.ts` |
| `ui/src/styles/` | The shared stylesheets (`index.css` imports all, in order), the token contract (`contract.ts`), `contrast.ts` |
| `ui/src/testing/` | Helpers for an app's tests, exported as `@burrow/ui/testing` and never from `index.ts` |
| `ui/src/texts.ts`, `classNames.ts`, `focusable.ts`, `attributes.ts` | Small shared pieces: `textsOf` and `capitalize`, the class-name join, `tabStops`, what Tab reaches (internal), `DataAttributes` |
| `ui/src/test-setup.ts` | The Vitest setup for the package's tests |
| `crates/burrow-core/` | Infrastructure without Tauri: `lock`, `fs`, `error`, `error_json`, `json_file`, `json_store`, `bus` (with `bus::standard`), `cli`, `instance`, `ipc`, `remote`, `keys`, `keybindings`, `lenient`, `pending`, `launch`, `chosen_paths`, `links`, `paths`, `log_dir`, `log_file`, `log_text`, `no_network`, `panic_log`, `process`, `secrets`, `sqlite_file`, `status`, `task`, `undo`, `usage`, `watch` (feature `watch`), `dates` (feature `dates`), `test_util` (feature `test-util`) ([crates.md](crates.md)) |
| `crates/burrow-tauri/` | Infrastructure on Tauri 2: `navigation`, `menu`, `log`, `settings_window`, `window`, `window_frame`, `panel`, `autostart`, `task`, `usage`, `remote`, `notifications` (feature `notifications`), `hotkeys` (feature `global-shortcut`), `launch`, `folders`, `file_panel` (feature `dialog`), `screens` (feature `screens`), `dev` |
| `playground/` | A Vite page that shows every component in both schemes, on its own palette (`palette.css`); `check/` clicks it through in headless Chrome |
| `tests/` | Repository checks: `repo.test.ts` (one version everywhere, manifests, package boundary, no home paths), `styles.test.ts` (no color literal, only known tokens, no state modifier, a complete playground palette), `exports.test.ts` (the package's entry points resolve), `docs.test.ts` (every export described in `ui.md`, every docs link resolves), `surface.test.ts` (every export named by a test, every component drawn in the playground), `window-state.test.ts` (every module with window state reached by `resetWindowState`), `keys-fixture.test.ts` with `fixtures/keys.json` (the bindings table the page's and the crates' tests share), `drift.test.ts` and `unused-commands.test.ts` (the blueprint's align scripts), `playground-check.test.ts` (the playground check's comparison) |
| `scripts/release.sh` | Sets the version everywhere, closes the changelog entry, commits and tags |
| `.claude/` | Burrow's own agents, rules and skills (a copy of the family process, adapted) |

Setting up a new app on Burrow: [new-app.md](new-app.md).

## Platform

macOS on Apple Silicon only, like the apps.
