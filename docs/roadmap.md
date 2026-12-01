# Roadmap

The one page that tracks progress: what is in Burrow, what moves in next and from which app, and what an
app does to adopt it. Every other page describes Burrow as it is. Paths are relative to each app's folder;
[extracting.md](extracting.md) is the procedure. A row moves from **Next** to **Done** when its module lands.

## Decisions

The choices the shared code rests on. All are in the catalog (`plugin/skills/app-blueprint/references/`); this table is
the short form with the reasons.

| # | Decision | Settled as |
|---|---|---|
| D1 | One token vocabulary | ADR 0010. Every app renames its palette to the contract below; no alias files. The names are the ones `ux.md` lists plus the control names (`--control`, `--field`, `--knob`). |
| D2 | One CSS class convention | ADR 0010. BEM with the majority's block names and no bare state classes: `.btn--primary`, `.icon-btn--tiny`, `.input`, `.segmented`, `.menu__item`, `.toast__title`, `.toast--error`, `.settings-row__text`, `.keycap`. |
| D3 | Texts in shared UI | English defaults with a `texts` prop (ADR 0007). Hamster passes its catalog's texts; a component never clones a `texts` object, so getters keep working. |
| D4 | One Switch pattern | `<input type="checkbox" role="switch">` with a label, as the three Settings kits already have it. |
| D5 | One command bus | The generic bus of Taskboard and TimeTracker, with a type parameter for titles so Hamster keeps "a missing translation does not compile"; Hamster moves onto it. |
| D6 | One query error policy | Every failed read toasts unless the query opts out (`meta.quiet`), as the catalog's `reads` entry and Hardening §5 already say: a silent failed read is the worse failure. Taskboard and TimeTracker turn their opt-in (`meta.failure`) around on adoption. |
| D7 | Settings fields that Rust refuses | The field keeps what was typed, with Rust's message below it; Esc or clearing the field brings the saved value back. Snapping back loses the input and hides what was wrong with it. |
| D8 | Order of modifier symbols | As macOS writes them: `⌃⌥⇧⌘`, so `⇧⌘K`. The native menu bar shows this order, and tooltips, the palette and Settings must match it. |
| D9 | Palette arrow keys | They wrap at both ends, like the menus (`ux.md` → Command palette already says so). |
| D10 | tokio in `burrow-core` | Allowed, with only the features a module uses (ADR 0005). No third crate. |
| D11 | One scheme attribute | `data-scheme` on `<html>` with the app's scheme name (five apps), not a content and a sidebar tone (TimeTracker, Daybook): one name per look keeps Burrow out of what a look consists of. The System accent is written as `data-accent="system"`. |

### The token contract (D1)

| Group | Tokens |
|---|---|
| Text | `--text`, `--text-strong`, `--text-secondary`, `--text-muted`, `--text-on-accent`, `--danger-text`, `--positive-text`, `--warning-text` |
| Surfaces | `--window-bg`, `--panel-bg`, `--fill-subtle`, `--fill-hover`, `--fill-pressed`, `--scrim`, `--tooltip-bg`, `--tooltip-text`, `--tooltip-border` |
| Controls | `--control`, `--control-pressed`, `--control-shadow`, `--field`, `--field-line`, `--knob` |
| Lines | `--border`, `--hairline` |
| Accent | `--accent`, `--accent-text`, `--focus-ring-color` (new: `--focus-ring` is a color in one lineage and a whole shadow in the other) |
| Shadows | `--shadow-popover`, `--shadow-raised` |
| Type | `--font-ui`, `--font-mono` |
| Motion | the tokens of `motion.css`, which Burrow owns |
| Metrics | control heights, radii and paddings as tokens with px defaults, added per component; TimeTracker sets them in rem so its Text size setting keeps scaling |

The list in code is `PALETTE_TOKENS` (`ui/src/styles/contract.ts`); the metric tokens and their defaults are
in [ui.md](ui.md) → Styles.

## Next

The first round is in (see **Done**). What follows, in this order:

| # | Step | Notes |
|---|---|---|
| 1 | Look at every component in the playground, in both schemes, and click each control twice | Not done yet: the components are covered by tests only. The first adopting app is otherwise the first visual check |
| 2 | The first release tag | `scripts/release.sh minor`, then the owner pushes the tag; apps pin it ([adopting.md](adopting.md)) |
| 3 | Taskboard adopts, then TimeTracker, then Hamster | One session per app, from the start prompt in [adopting.md](adopting.md). What does not fit comes back here as a change and a new tag |
| 4 | Candidates the first round left out | A slot at the foot of the Settings page list (Hamster's profile row); a tray built from `plan` and `Plan::update_from` (three apps build theirs separately); a Rust label for a binding (`⇧⌘K`), which three apps have; a check that every registered Tauri command has a caller |

## What each app does when it adopts

| | Hamster | TimeTracker | Taskboard |
|---|---|---|---|
| Palette (D1) | few renames; add `--text-strong`, `--fill-pressed`, `--control*`, `--field*`, `--knob`, `--focus-ring-color` | 28 names, about 270 `var()` uses | drop the `--settings-` prefix; add `--focus-ring-color` |
| Classes (D2) | `field` → `input`, `kbd` → `keycap` | `btn-x` → `btn--x`, bare state classes | `btn-x` → `btn--x`, bare state classes |
| Texts (D3) | passes `useT()` texts in every wrapper | none (English defaults) | none |
| Menus | `texts`; the PDF view reads `useOverlays()`; the store fields go | the slice goes; passes `keyboardOpened` | the slice goes |
| Settings | reshape `Segmented` call sites, pass texts | page-props wrapper, ranker change | mechanical |
| Commands (D5) | `commands/`, `menu/` and the keybindings file move to the bus | union of bus extensions | union of bus extensions |
| Overlays | wrappers pass texts; `pdfCover` reads the registry; sheets placed with `--sheet-place`, `--sheet-inset` | `Modal variant` uses become `Modal`, `Popover` or its own panel; sheets that closed on a scrim press pass `dismissOnScrim` | sheets that closed on a scrim press pass `dismissOnScrim` |
| Toasts, confirm | store fields go; `toast()` wrapper logs errors | the slice goes; same wrapper | the slices go; same wrapper |
| Tests | reset the package's state in `test-setup.ts` | the same | the same |
| Rust | `pub use` re-exports for `lock`, `json_file`, `log_text`; `From<SaveError>`; the no-network test calls the helper | the same; `write_atomic` call sites | the same; the no-network test with its allow list |

The steps in order, for any app: [adopting.md](adopting.md).

## Left in the apps

Found in one app only, or too small to share: `useAutoGrow` (Taskboard), `useDebounced` (TimeTracker),
`pending` and `autostart` (TimeTracker), Hamster's `write_private_file` and `write_file_atomically` wrappers.
The error core: the apps share only three kinds and a ten-line serializer, and the generated TypeScript type
must stay in each app, so each keeps its `AppError` and converts Burrow's module errors into it.

## Plugin

| Item | Direction |
|---|---|
| Generic agents (`ci`, `write-ts-unit-test`, `write-rust-unit-test`, `review-code-cleanliness`) | into the plugin, reading the app's commands from its `CLAUDE.md`; the per-app copies go |
| `clean-up-code` skill | into the plugin as is |
| Template drift check | a plugin command that compares an app with `templates/` and lists the differences |
| Upgrade mode | a mode of the skill that moves an app to a new Burrow tag by following the changelog's migration steps |
| Catalog references | entries point their **Reference** at Burrow modules as they land (owner's consent per change) |

## Stays in the apps

Hamster's `tr!` translations and `journal.jsonl`, `money.rs` and PDFKit; every app's domain pages, IPC
message variants, commands and menus; the window shells beyond sidebar, main area and the root hosts.

## Done

Described in [ui.md](ui.md) and [crates.md](crates.md); the release each landed in is in `CHANGELOG.md`.

| Module | To check when an app adopts |
|---|---|
| `burrow-core`: `lock`, `fs`, `json_file`, `log_text`, `test_util` | each app's `From<SaveError> for AppError` (Hamster translates the unreadable-file message); Hamster's two writer wrappers stay in Hamster on top of `write_atomic` |
| Keys: `parseBinding`, `chordLabel`, `chordOfEvent`, `matchesBinding`, `keyVerdict` | labels change (`⌘⇧K` to `⇧⌘K`, `↵` to `↩`, `␣` to `Space`), so tests that assert them do too; every app overlay registers with `useOverlay` or its keys leak through; Taskboard marks the commands that run above a sheet with `aboveOverlays`; Hamster's accelerators parse as they are and its checkboxes stop counting as typing |
| Page commands: `registerPageCommands`, scopes, `setBindingOverrides`, `installPageKeys`, `runPageCommand` | each app deletes its registry and scopes and keeps its pure binding edits over `bindingOf` and `bindingHolders`; the ids its `REPEATABLE` and `MODAL_ALLOWED` sets held become `repeatable` and `aboveOverlays` on the commands; app-only fields (`menu`, `bus`) move to a side table by id; Taskboard drops its `global` scope and `shadows`; Hamster keeps bindings in Rust until it moves onto the bus, so it registers page commands without `defaultBinding` |
| `burrow-core`: `instance`, `ipc` | each app keeps its message enum and error and implements `Handler` on a struct around its `AppHandle`; the lock from `forward_or_lock` must reach the place that calls `bind`; an unparsable line is now answered (tests that expected silence flip); TimeTracker's `watch` moves to `keep_open` and `open_request`; Hamster's `wait_for_instance` goes, its `answer_here` and `ask` stay |
| Theme: `applyAppearance`, `useAppearance`, `applyTextSize` | Hamster and Taskboard drop their `theme.ts` and their own `restyling` rule, no selector changes; TimeTracker passes `{ light: lightScheme, dark: darkScheme }` and its palettes key on `data-scheme` (`default`, `light`, `dark`) instead of `data-content` and `data-sidebar`, which stay only on its Settings preview tiles |
| `burrow-core`: `bus`; `burrow-tauri`: `menu` | each app drops its bus and menu building, keeps its registrations and adds `From<BusError>` for its error; menu tables become a function returning `MenuSpec`s and checked state moves to bus checks (Taskboard caches its place in memory for them); Hamster's `COMMANDS` catalog becomes registrations with its `Text` as the title type and its default keys move to the menu items; trays stay the apps'. In the running app: native items, in-place updates without flicker, a rebuild on a key change, check items after a click |
| Palette: `Palette` | each app maps its items to `PaletteRow`s in `PaletteSection`s and keeps its ranking, queries and what a run does; modified Returns move to `onKeyDown`, footers to `footer`; Taskboard's issue rows (bold matches, status pill, second line) need its own row content or stay its own list; TimeTracker's arrows wrap and its subtitle moves to the right; Hamster gains captions and its stale Return is kept instead of dropped. The look in each app (shadow, highlight, caption style) is set with the `--palette-*` tokens |
| `burrow-core`: `keys`, `keybindings` | each app's keybindings store becomes a wrapper with `From<KeyError>`; TimeTracker and Taskboard can keep sending the whole map (`KeyEdit::replace`); Hamster keeps its rules about allowed keys and its refusal of a taken key on top of `holders`, and its existing file loads as it is and is rewritten in the stored form with the first edit (an older Hamster build would not read that form) |
| `burrow-core`: `log_dir`; `burrow-tauri`: `log` | each app drops its `log_dir()`, its log plugin setup and its level plugin and registers the three plugins in order; Daybook prepares its second log file itself. In the running app: the folder is private before the file opens, rotation, the level |
| `@burrow/ui/query`: `createQueryClient`, `invalidate`, `catchUpOnShow` | each TanStack app deletes its own `Register` declaration (a second one does not compile) and its `invalidate`; every window mounts `catchUpOnShow`; Taskboard and TimeTracker audit every query: it now reports unless it is `quiet`, with `meta.failure` as its label; their payload-keyed invalidation tables keep calling `invalidate`; Hamster's running reads are rerun after they settle instead of restarted |
| Settings: `SettingsWindow`, blocks, fields, `ShortcutRecorder`, `StatusValue` | each app builds a `pages` array (Taskboard's registry and group order become array order) and holds `page` and `reveal`; classes move to the `settings-*` blocks and the apps' `--settings-*` colors become overrides of the alias tokens; Taskboard's fields stop snapping back (D7) and its `space:<id>` view becomes a detail page; TimeTracker's ranking tests change with the shared ranker and its pages get a wrapper for their props; Hamster passes its texts, its profile row at the list's foot needs a slot Burrow does not have yet, and its recorder reports `Mod+…` |
| `burrow-core`: `json_store` | Taskboard and TimeTracker swap their copy for a re-export (an unchanged update no longer writes the file); Hamster's two-file `SettingsStore` keeps its shape on `JsonFile`; a CLI or MCP path opens with `open_read_only` |
| `burrow-core`: `no_network`; `burrow-tauri`: `navigation` | Taskboard's allow list for its gateway crates |
| Style base: `motion.css`, `metrics.css`, `base.css`, `controls.css`, `PALETTE_TOKENS` | every app's palette rename; the look of each app's controls on the shared metrics (Hamster's taller buttons need overrides); TimeTracker's rem scaling |
| Pure helpers: `rank`, `place`, `contrast`, `window/*`, the motion hooks | TimeTracker's palette ranks with another algorithm today |
| Overlays: registry, `Modal`, `confirm`, `Popover`, toasts, `TooltipHost`, `ErrorBoundary`, `useWindowErrors` | Hamster's PDF cut-outs through `useOverlays()`; sheets no longer close on a scrim press by default (TimeTracker, Taskboard did); TimeTracker's `Modal variant` popovers and panels |
| Menus: state, `MenuHost`, `PopUpButton`; `SegmentedControl` | the accent highlight in Taskboard (grey there, and in `ux.md`); a button's menu starting on its checked row in Taskboard and TimeTracker; Hamster's `Segmented` call sites |
