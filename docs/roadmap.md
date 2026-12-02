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

Two rounds are in and Taskboard has adopted them (see **Done**). What follows, in this order:

| # | Step | Notes |
|---|---|---|
| 1 | Look at every component in the playground, in both schemes, and click each control twice | Before the next adoption: several look changes showed only in Taskboard's running app |
| 2 | A release with Taskboard's feedback | `scripts/release.sh patch` when the owner asks, then the owner pushes the tag; Taskboard moves its pin and drops its workarounds (the `Done` row of the feedback lists them) |
| 3 | A **Behavior changes** section in `CHANGELOG.md` beside **Migration** | What an app notices without changing code (a toast for every failed read, no write for an unchanged value, log file modes, IPC error replies, the scrim cancelling): each line a check in the adopting app's running build. `docs/releasing.md`, `adopting.md` and `release.sh` learn the section |
| 4 | Adoption on path dependencies | While an app adopts, it points at `../burrow` (`link:` in `package.json`, a `[patch]` with a path in Cargo) and moves to the tag at the end, as ADR 0008 already has the reference app do: a Burrow fix is tried in minutes instead of waiting for a pushed tag. `adopting.md` and the start prompt say how |
| 5 | Burrow's CSS in a cascade layer (`@layer burrow`) | The app's own CSS then wins without specificity fights and an app imports `styles.css` whole even while its own `.sidebar` or `.settings-row` still exists (Taskboard imports 17 files one by one). Changes which rule wins in an adopted app, so it is a Behavior change with a check of each app's overrides. A class prefix (`bw-`) is the alternative and would rename every class (ADR 0010) |
| 6 | The upgrade mode of the plugin (see **Plugin**) | Taskboard is the first app to move to a newer tag and its test case |
| 7 | The apps adopt: TimeTracker, Hamster, then Launcher, Claude Manager, Daybook, DataBee | One plan per app, from the start prompt in [adopting.md](adopting.md). What does not fit comes back here as a change and a new tag. Launcher and Claude Manager share a lineage, so the second is quick after the first; DataBee is the oldest and has the most to rename |
| 8 | Candidates not in Burrow yet | See the table below |

### Candidates

What another app would use as is, not in Burrow yet. Each moves in with the first app that adopts the
modules around it, or sooner when an app asks for it.

| Candidate | In | What holds it back |
|---|---|---|
| A tray from `plan` and `update_from` | Launcher, TimeTracker, Daybook `tray.rs` | A tray changes labels in place (a timer, a status line) and a label change is a rebuild today; needs a label in `ItemChange`, and building or refilling any `Menu`, not only the bar |
| One menu item shared by several commands | DataBee (`MenuSlot::Shares`) | `MenuSpec` has no item several commands share |
| Page-command prefix families (`go.source.<key>`) | Claude Manager | The registry knows single ids; a command per entry works meanwhile |
| The CLI frame: clap, exit codes, `--json`, reply printing | all; Taskboard `cli/reply.rs` | Each is tied to its message enum; the shared part is the exit codes and Taskboard's reply printer |
| Launch events and deep links held until the page listens | Taskboard (`useAppEvents.ts`, `on_page_load` in `app.rs`: before load, while open, across a reload, hidden, under StrictMode), TimeTracker, DataBee, Daybook | Taskboard's is complete: `useLaunchEvents(handler)` in `@burrow/ui` and a hold across a page load in `burrow-tauri`, on `LaunchQueue`; what a link means stays the app's |
| Keychain secrets behind a trait | Daybook, DataBee, Taskboard | Three shapes: Daybook's `Keychain::new(service)` with a zeroizing `Secret`, plus Taskboard's read cache and a service per build |
| A process runner: login shell, tool PATH, timeout, capped output | Launcher, Claude Manager, Daybook | Diverged |
| Window helpers: hide on close, Dock reopen, `page_command` emit; a non-activating panel | most (Taskboard `window/mod.rs`); Launcher, Daybook, TimeTracker for the panel | Differ by tray and Dock behavior |
| Status facts: build, folders, the CLI link | Launcher, Claude Manager, DataBee, Taskboard (`diagnostics/`) | The Rust producer for `DiagnosticsGroups`; only `tilde` is shared so far |
| A window snapshot for the dev scripts | Claude Manager, Hamster, Daybook | Not compared |
| List keys (↑↓, type-ahead), back and forward history | Claude Manager; Taskboard and Hamster in part | One full copy |
| `data-*` pass-through on shared controls | DataBee and Daybook (their Stage) | No component passes attributes through |
| Chrome that scales with the text size | DataBee, TimeTracker | Shared CSS has px sizes outside `metrics.css`; an app that zooms needs them as tokens |
| `Modal` variants (`panel`, `bare`), a sheet's own accent | DataBee | TimeTracker's variants became `Popover` and its own panel; compare DataBee's first |
| A check that every registered Tauri command has a caller | none yet | New |
| A text area that grows with its text (`useAutoGrow`) | Taskboard | Not moved yet |
| Text edited in place: ↩ and blur save, Esc cancels | Launcher `InlineText`, Taskboard `InlineRename` | Two copies to compare |
| Calls with their failure shown: run a call and toast `failure: <reason>`; an `invalid_input` error as a field's refusal | Taskboard (`state/requests.ts` `attempt`, `runCommand`; `refusalOf`) | The error's kind is the app's, so the helpers take a function that reads it; `refusalOf` goes beside the commit fields (D7) |
| A typed mock of the app's API for tests, firing events at the registered listeners | Taskboard (`test/apiMock.ts`), a copy in every app | A `@burrow/ui/testing` door with `createInvokeMock<Api>()` and `emit()`; the app's API type is the parameter |
| Relative times ("just now", "5 min ago", "yesterday at 09:12") | Taskboard (`lib/relativeTime.ts`) | Compare TimeTracker and Daybook; the texts come in as props |
| A tile with a letter, emoji or icon on a color, and its picker | Taskboard (`look.rs`, `components/look/`) | Compare the tiles of Launcher and Daybook |
| One error trait every Burrow error implements (`kind`, `message`) | every app writes `From<SaveError>`, `From<BusError>`, `From<KeyError>` | A blanket `impl<E: Trait> From<E> for AppError` collides with the app's other `From` impls under Rust's coherence rules, so the trait saves the match inside each impl, not the impls; decide with the next app |
| Commands that layer are no clash on the Shortcuts page (two Escapes: "Close the preview" over "Back from the Issue view") | Taskboard | `bindingHolders` already skips fallbacks and scopes that never apply together, but reports a scope nested in another; needs a declared relation (`exclusiveWith`) or a rule for nested scopes |

## What each app does when it adopts

| | Hamster | TimeTracker | Taskboard |
|---|---|---|---|
| Palette (D1) | few renames; add `--text-strong`, `--fill-pressed`, `--control*`, `--field*`, `--knob`, `--focus-ring-color` | 28 names, about 270 `var()` uses | drop the `--settings-` prefix; add `--focus-ring-color` |
| Classes (D2) | `field` → `input`, `kbd` → `keycap` | `btn-x` → `btn--x`, bare state classes | `btn-x` → `btn--x`, bare state classes |
| Texts (D3) | passes `useT()` texts in every wrapper | none (English defaults) | none |
| Menus | `texts`; the PDF view reads `useOverlays()`; the store fields go | the slice goes; passes `keyboardOpened` | the slice goes |
| Settings | reshape `Segmented` call sites, pass texts | page-props wrapper, ranker change | mechanical |
| Commands (D5) | `commands/`, `menu/` and the keybindings file move to the bus | union of bus extensions | union of bus extensions |
| Overlays | wrappers pass texts; `pdfCover` reads the registry; sheets placed with `--sheet-place`, `--sheet-inset`; sheets that must not close on a scrim press pass `dismissOnScrim={false}` | `Modal variant` uses become `Modal`, `Popover` or its own panel | none |
| Toasts, confirm | store fields go; `toast()` wrapper logs errors | the slice goes; same wrapper | the slices go; same wrapper |
| Tests | reset the package's state in `test-setup.ts` | the same | the same |
| Rust | `pub use` re-exports for `lock`, `json_file`, `log_text`; `From<SaveError>`; the no-network test calls the helper | the same; `write_atomic` call sites | the same; the no-network test with its allow list |

### The four apps of the second round

What each has that the shared modules replace, and what it changes beyond the rows above. All four rename
their palettes and classes (D1, D2) and get the D8 key labels (`⇧⌘K`, `↩`, `Space`).

| | Launcher | Claude Manager | Daybook | DataBee |
|---|---|---|---|---|
| Fits as is | segmented, pop-up, tooltip, rank, theme, query client, confirm, toasts, menus, page commands, Settings blocks and shell, the bus, IPC, instance, `json_file`, `lock` | the same, plus the query events and `StatusValue` | the same without Query; `json_store`, keybindings (`KeyEdit::replace`), `PendingReplies`, autostart | the same without Query and the bus; `PendingReplies`, `lenient` |
| Settings | registry sorted into `pages`; `ShortcutsPage` with `Plan::shortcuts` and `check_key`; `onRecordingChange` rests the menu keys | the same; `AppearanceRow` with its extra "Default" option | pages get a props wrapper; global hotkeys as a group with `accepts` and `removable={false}`; ⌘F through `focusSettingsSearch` | registry becomes the array builder; `Group list`; fields stop snapping back (D7) |
| Menu bar | `Item::no_key` for Quit; an override the menu cannot take no longer falls back to the default | four `Submenu`s refilled in place, `Item::checked` for data checks | paused keys through `plan_with`; keys stay fixed | a key without ⌘ or ⌃ shows after the label, as today |
| Store | `try_update`, `open_keeping_dropped` | `JsonStore::in_memory` in its tests; its file writer stays its own | as is | adds `From<SaveError>` |
| Theme | as is | `default` becomes one scheme name (D11) | two attributes become `data-scheme` (D11), four palette files rekeyed | maps its three settings to a `SchemeChoice` |
| Palette | `variant="panel"` in its own window | `note`, `meta`, trailing checks | `variant="panel"`; `emptyOnBlank` | `content` rows, `attributes`, ⌘-click through `onRun`'s event |
| Stays its own | the process port, tray, global shortcut, window frame | the fingerprint-checked writer, terminal launcher, plans | the vault precondition as a bus `guard`; tray, hotkeys, secrets, HTTP | the command catalog as bus `meta`; its Stage attributes, `LongList`, the SQL editor |

**Cosy Mummel** is a SwiftUI shell over synchronous Rust, so `@burrow/ui` and `burrow-tauri` do not apply
and it shares the design language and the plugin only. Of `burrow-core`, `lock` and `create_private_dir`
drop in. The rest would need what no other app needs: a server and a bus without an async runtime, a 1 MB
message limit, a JSON save that keeps unknown keys, a streaming atomic write. It keeps its own.

The steps in order, for any app: [adopting.md](adopting.md).

## Left in the apps

Tied to one app, replaced, or too small to share: `useApiResult` (Daybook and DataBee, which Query
replaces), Hamster's `write_private_file` and `write_file_atomically` wrappers, the one-line folder reveals.
The error core: the apps share only three kinds and a ten-line serializer, and the generated TypeScript type
must stay in each app, so each keeps its `AppError` and converts Burrow's module errors into it.

## Plugin

| Item | Direction |
|---|---|
| Upgrade mode | a mode of the skill that moves an app to a new Burrow tag by following the changelog's Migration and Behavior changes; first in line, with Taskboard as its test case |
| Generic agents (`ci`, `write-ts-unit-test`, `write-rust-unit-test`, `review-code-cleanliness`) | into the plugin, reading the app's commands from its `CLAUDE.md`; the per-app copies go |
| `clean-up-code` skill | into the plugin as is |
| Shared scripts | `release.sh`, `install.sh` and the signing scripts into the plugin, configured by bundle id; an "adopt step" skill with the rules every adoption step repeats |
| Dev hooks over the debug socket | `menu dump` (the plan as JSON), `menu click <id>` (through `MenuBar::clicked`), `screenshot <window label>`, `key <chord>`, in `burrow-tauri`'s `dev`; one `burrow dev` CLI that finds the debug app by bundle id. Replaces AppleScript, which matched the release app by process name, and `pgrep` patterns that miss launches with options |
| Template drift check | a quick plugin command that compares an app with `templates/`; `align` covers it inside a full audit |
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
| Settings: `SettingsWindow`, blocks, fields, `ShortcutRecorder`, `StatusValue` | each app builds a `pages` array (Taskboard's registry and group order become array order) and holds `page` and `reveal`; classes move to the `settings-*` blocks and the apps' `--settings-*` colors become overrides of the alias tokens; Taskboard's fields stop snapping back (D7) and its `space:<id>` view becomes a detail page; TimeTracker's ranking tests change with the shared ranker and its pages get a wrapper for their props; Hamster passes its texts and its recorder reports `Mod+…` |
| `burrow-core`: `json_store` | Taskboard and TimeTracker swap their copy for a re-export (an unchanged update no longer writes the file); Hamster's two-file `SettingsStore` keeps its shape on `JsonFile`; a CLI or MCP path opens with `open_read_only` |
| `burrow-core`: `no_network`; `burrow-tauri`: `navigation` | Taskboard's allow list for its gateway crates |
| Style base: `motion.css`, `metrics.css`, `base.css`, `controls.css`, `PALETTE_TOKENS` | every app's palette rename; the look of each app's controls on the shared metrics (Hamster's taller buttons need overrides); TimeTracker's rem scaling |
| Pure helpers: `rank`, `place`, `contrast`, `window/*`, the motion hooks | TimeTracker's palette ranks with another algorithm today |
| Overlays: registry, `Modal`, `confirm`, `Popover`, toasts, `TooltipHost`, `ErrorBoundary`, `useWindowErrors` | Hamster's PDF cut-outs through `useOverlays()`; a scrim press cancels every sheet unless it passes `dismissOnScrim={false}` (the owner's decision); TimeTracker's `Modal variant` popovers and panels |
| Menus: state, `MenuHost`, `PopUpButton`; `SegmentedControl` | the accent highlight in Taskboard (grey there, and in `ux.md`); a button's menu starting on its checked row in Taskboard and TimeTracker; Hamster's `Segmented` call sites |
| Settings default pages: `ShortcutsPage`, the Appearance rows, `AboutPage`, `LaunchAtLoginRow`, `DiagnosticsGroups`, `navFooter` | every app's Shortcuts page becomes a list of groups plus `holders`, `refuse` and `onChange`; palettes gain `--accent-hue-<hue>` and scheme rules that match any element; Hamster's profile row moves to `navFooter`; the two reassign wordings become one |
| Scroll boxes: `.scroller--x`, `.scroller--bare`, `scrollRuleProblems` | every selector with its own `overflow: auto` moves to the class in markup; Launcher and Claude Manager drop `scrollbar-gutter`; the two tab bars use the bare variant |
| Shell pieces: `Sidebar`, `Splitter`, `ShortcutsDialog`, `prompt`, `useDebounced`, `setFocusFallback` | Hamster's profile switcher and Daybook's Slack status go into the sidebar's `footer`; TimeTracker's and DataBee's splitters swap as is, Claude Manager's gains keys; Launcher and Claude Manager set their list as the focus fallback |
| `burrow-core`: `lenient`, `pending`, `launch`, `paths`, key labels, the store's repair variants, bus `meta` and `guard` | each app's `launch.rs` keeps its message enum and its emit; four Rust key labels become `binding_label` |
| `burrow-tauri`: submenus and refills, paused keys, `Plan::shortcuts`, `settings_window`, `autostart`, `dev` | the env prefix and window labels are the app's; in a running app: a refill with the menu open, recording ⌘Q while paused, the first `?page=` open |
| Taskboard's feedback: `fromMenuBar`, a menu closed by any command run, `useOpenSettings`, `useDraft`, `DateField`, `Palette` `aside` and `onHighlight`, `JsonStore::save`, `RotatingLog`, `Spec::new`, overrides of unknown commands kept | each app's `page_command` listener and notification handler pass `fromMenuBar`; rotated logs are numbered (`<name>.1.log`), the old dated ones stay in the folder. Taskboard drops `fromOverlay` for menu runs, its `OpenSettingsPage` context, its date field, the `Places::next` bump, its `Command` alias and the `F24` defaults |
