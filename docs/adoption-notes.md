# Adoption notes

What an app changes when it first adopts Burrow, for the apps that have not yet: the family decisions the
shared code rests on, what each app replaces, what to check per module, and what stays in the apps. The
procedure is [adopting.md](adopting.md); moving to a newer tag is the plugin's `upgrade` mode (adopting.md →
Upgrading), which reads the Migration notes in `CHANGELOG.md`. Paths are relative to each app's folder.

## Decisions the shared code rests on

All are in the catalog (`plugin/skills/app-blueprint/references/`); this is the short form with the reasons.

| # | Decision | Settled as |
|---|---|---|
| D1 | One token vocabulary | ADR 0010. Every app renames its palette to the token contract ([ui.md](ui.md) → Styles); no alias files. |
| D2 | One CSS class convention | ADR 0010. BEM with the majority's block names and no bare state classes: `.btn--primary`, `.icon-btn--tiny`, `.input`, `.segmented`, `.menu__item`, `.toast__title`, `.toast--error`, `.settings-row__text`, `.keycap`. |
| D3 | Texts in shared UI | English defaults with a `texts` prop (ADR 0007). Hamster passes its catalog's texts; a component never clones a `texts` object, so getters keep working. |
| D4 | One Switch pattern | `<input type="checkbox" role="switch">` with a label. |
| D5 | One command bus | The generic bus, with a type parameter for titles so Hamster keeps "a missing translation does not compile"; Hamster moves onto it. |
| D6 | One query error policy | Every failed read toasts unless the query opts out (`meta.quiet`), as the catalog's `reads` entry and Hardening §5 say: a silent failed read is the worse failure. |
| D7 | Settings fields that Rust refuses | The field keeps what was typed, with Rust's message below it; Esc or clearing the field brings the saved value back. Snapping back loses the input and hides what was wrong with it. |
| D8 | Order of modifier symbols | As macOS writes them: `⌃⌥⇧⌘`, so `⇧⌘K`. The native menu bar shows this order, and tooltips, the palette and Settings match it. |
| D9 | Palette arrow keys | They wrap at both ends, like the menus. |
| D10 | tokio in `burrow-core` | Allowed, with only the features a module uses (ADR 0005). No third crate. |
| D11 | One scheme attribute | `data-scheme` on `<html>` with the app's scheme name, not a content and a sidebar tone: one name per look keeps Burrow out of what a look consists of. The System accent is written as `data-accent="system"`. |

## Per app

All rename their palettes and classes (D1, D2) and get the D8 key labels (`⇧⌘K`, `↩`, `Space`).

**Hamster**

| | |
|---|---|
| Palette (D1) | few renames; add `--text-strong`, `--fill-pressed`, `--control*`, `--field*`, `--knob`, `--focus-ring-color` |
| Classes (D2) | `field` → `input`, `kbd` → `keycap` |
| Texts (D3) | passes `useT()` texts in every wrapper |
| Language switch | Burrow re-reads `texts` on every render, so a wrapper passing `useT()` switches with it; besides that: `setTimeLocale` and `timeAgo`/`shortWhen` `texts` per language; `Native::with_text` for every macOS menu item; the Settings window retitled by the app (`SettingsWindow` sets its title once); own `From` impls instead of `from_burrow_errors!` for errors the window shows (`SaveError`, `BusError`, `KeyRefusal`, `AutostartError` display English). Stays English as today: key names in labels (`Space`). An open `confirm()`, `prompt()`, toast or menu keeps the language it opened in |
| Menus | `texts`; the PDF view reads `useOverlays()`; the store fields go |
| Settings | reshape `Segmented` call sites, pass texts |
| Commands (D5) | `commands/`, `menu/` and the keybindings file move to the bus |
| Overlays | wrappers pass texts; `pdfCover` reads the registry; sheets placed with `--sheet-place`, `--sheet-inset`; sheets that must not close on a scrim press pass `dismissOnScrim={false}` |
| Toasts, confirm | store fields go; a `toast()` wrapper logs errors |
| Tests | reset the package's state in `test-setup.ts` |
| Rust | `pub use` re-exports for `lock`, `json_file`, `log_text`; `From<SaveError>`; the no-network test calls the helper |

**Launcher, Daybook, DataBee**

| | Launcher | Daybook | DataBee |
|---|---|---|---|
| Fits as is | segmented, pop-up, tooltip, rank, theme, query client, confirm, toasts, menus, page commands, Settings blocks and shell, the bus, IPC, instance, `json_file`, `lock` | the same without Query; `json_store`, keybindings (`KeyEdit::replace`), `PendingReplies`, `useApiResult`, `useAutosave`; autostart through `plugin_with_debug_agent`, so the debug build keeps its own toggle | the same without Query and the bus, its Stage anchors through `attributes` (`data-*`) on each component; `PendingReplies`, `lenient`, `useApiResult` |
| Settings | registry sorted into `pages`; `ShortcutsPage` with `Plan::shortcuts` and `check_key`; `onRecordingChange` rests the menu keys | pages get a props wrapper; global hotkeys as a group with `accepts` and `removable={false}`, stored in Burrow's form and handed to the global-shortcut plugin through `accelerator(binding)`, whose text it parses; ⌘F through `focusSettingsSearch` | registry becomes the array builder; `Group list`; fields stop snapping back (D7) |
| Menu bar | `Item::no_key` for Quit; an override the menu cannot take no longer falls back to the default | paused keys through `plan_with`; keys stay fixed | a key without ⌘ or ⌃ shows after the label, as today |
| Store | `try_update`, `open_keeping_dropped` | as is | adds `From<SaveError>` |
| Theme | as is | two attributes become `data-scheme` (D11), four palette files rekeyed | maps its three settings to a `SchemeChoice` |
| Palette | `variant="panel"` in its own window | `variant="panel"`; `emptyOnBlank` | `content` rows, `attributes`, ⌘-click through `onRun`'s event |
| Stays its own | the process port, tray, global shortcut, window frame | the vault precondition as a bus `guard`; tray, hotkeys, secrets, HTTP | the command catalog as bus `meta`; its Stage attributes, `LongList`, the SQL editor |

## Per module

| Module | To check when an app adopts |
|---|---|
| `burrow-tauri`: `panel` | Launcher, Daybook and TimeTracker drop their class swap and keep their class names (`c"LauncherPanel"`), with `Keyboard::Never` and a second name for Daybook's rail; Launcher's `make_panel` becomes `make` + `place(Spaces::Active, Level::PopUpMenu)` + `set_alpha(0.0)`, Daybook's `set_sticky` becomes `place`, TimeTracker's `place(Spaces::All, Level::Status)`; each logs the `false` of `make` itself. Launcher keeps `allow_hiding`. In the running app: the panel takes the keys while the app in front stays active, it shows over a full-screen app, ⌘` skips it |
| `burrow-tauri`: `dev::webkit` | Claude Manager drops `dev/snapshot.rs` and calls `snapshot` and `keep_painting(window, "CLAUDE_MANAGER")`, mapping `WebViewError` into its `AppError`; its CLI and scripts stay. An app's dev socket adds `snapshot` and a value-returning `eval` the same way. In the running app: a covered window's snapshot shows the traffic lights and rounded corners |
| Plugin: `burrow:clean-up-code` | the app deletes `.claude/skills/clean-up-code/` and calls `burrow:clean-up-code` in its `ship-step` and `.claude/rules/commits.md`; DataBee and Daybook drop their small local edits to it or name them for the plugin |
| `burrow-core`: `lock`, `fs`, `json_file`, `log_text`, `test_util` | each app's `From<SaveError> for AppError` (Hamster translates the unreadable-file message); Hamster's two writer wrappers stay in Hamster on top of `write_atomic`; log lines name a file by its name only, so a test that asserts a path in a log line changes |
| Keys: `parseBinding`, `chordLabel`, `chordOfEvent`, `matchesBinding`, `keyVerdict` | labels change (`⌘⇧K` to `⇧⌘K`, `↵` to `↩`, `␣` to `Space`), so tests that assert them do too; every app overlay registers with `useOverlay` or its keys leak through; commands that run above a sheet are marked `aboveOverlays`; Hamster's accelerators parse as they are and its checkboxes stop counting as typing |
| Page commands: `registerPageCommands`, scopes, `setBindingOverrides`, `setMenuKeys`, `installPageKeys`, `runPageCommand`, `PageCommand.exclusiveWith` | each app deletes its registry and scopes and keeps its pure binding edits over `bindingOf` and `bindingHolders`; the ids its `REPEATABLE` and `MODAL_ALLOWED` sets held become `repeatable` and `aboveOverlays` on the commands; app-only fields (`menu`, `bus`) move to a side table by id; commands that never apply at once declare `exclusiveWith` instead of showing a clash; an app whose keys are menu accelerators hands them to `setMenuKeys` for its tooltips; Hamster keeps bindings in Rust until it moves onto the bus, so it registers page commands without `defaultBinding` |
| `burrow-core`: `instance`, `ipc` | each app keeps its message enum and error and implements `Handler` on a struct around its `AppHandle`; the lock from `forward_or_lock` must reach the place that calls `bind`; an unparsable line is answered (tests that expected silence flip); Hamster's `wait_for_instance` goes, its `answer_here` and `ask` stay |
| Theme: `applyAppearance`, `useAppearance`, `applyTextSize` | Hamster drops its `theme.ts` and its own `restyling` rule, no selector changes |
| `burrow-core`: `bus`; `burrow-tauri`: `menu` | each app drops its bus and menu building, keeps its registrations and adds `From<BusError>` for its error; menu tables become a function returning `MenuSpec`s and checked state moves to bus checks; Hamster's `COMMANDS` catalog becomes registrations with its `Text` as the title type and its default keys move to the menu items; trays stay the apps'. In the running app: native items, in-place updates without flicker, a rebuild on a key change, check items after a click, a refill with the menu open, recording ⌘Q while paused |
| Palette: `Palette` | each app maps its items to `PaletteRow`s in `PaletteSection`s and keeps its ranking, queries and what a run does; modified Returns move to `onKeyDown`, footers to `footer`; Hamster gains captions and its stale Return is kept instead of dropped. The look (shadow, highlight, caption style) is set with the `--palette-*` tokens |
| `burrow-core`: `keys`, `keybindings` | each app's keybindings store becomes a wrapper with `From<KeyError>`; an app that sends the whole map keeps doing so (`KeyEdit::replace`); page commands defined in TypeScript add their defaults with `KeyDefaults::with`; Hamster keeps its rules about allowed keys and its refusal of a taken key on top of `holders`, and its existing file loads as it is and is rewritten in the stored form with the first edit (an older Hamster build would not read that form) |
| `burrow-core`: `log_dir`; `burrow-tauri`: `log` | each app drops its `log_dir()`, its log plugin setup and its level plugin and registers the three plugins in order; an app with a second log file (Daybook's `Actions.log`) builds the plugin from `log_builder_routing(target, file)`, so those records stay out of `<app name>.log`. Rotated logs are numbered (`<name>.1.log`); the old dated ones stay in the folder. In the running app: the folder is private before the file opens, rotation, the level |
| `@burrow/ui/query`: `createQueryClient`, `invalidate`, `catchUpOnShow` | an app on TanStack Query deletes its own `Register` declaration (a second one does not compile) and its `invalidate`; every window mounts `catchUpOnShow`; every query reports a failed read unless it is `quiet` (D6), with `meta.failure` as its label; Hamster's running reads are rerun after they settle instead of restarted |
| Settings: `SettingsWindow`, blocks, fields, `ShortcutRecorder`, `StatusValue`, `useDraft`, `useOpenSettings` | each app builds a `pages` array and holds `page` and `reveal`; classes move to the `settings-*` blocks and the app's `--settings-*` colors become overrides of the alias tokens; fields stop snapping back (D7); pages get a wrapper for their props where they take others; Hamster passes its texts and its recorder reports `Mod+…` |
| Settings default pages: `ShortcutsPage`, `menuShortcutGroups`, the Appearance rows, `AboutPage`, `LaunchAtLoginRow`, `DiagnosticsGroups`, `navFooter` | every app's Shortcuts page becomes a list of groups plus `holders`, `refuse` and `onChange`; palettes gain `--accent-hue-<hue>` and scheme rules that match any element; Hamster's profile row moves to `navFooter`; the two reassign wordings become one; a Status page built in Rust uses `status::StatusRow`; TimeTracker's `bind`/`reassign` (`shortcutEdits.ts`) and Taskboard's `withBinding` (`commands/registry.ts`) become `withBinding` |
| `burrow-core`: `json_store` | a copied store becomes a re-export (an unchanged update does not write the file); Hamster's two-file `SettingsStore` keeps its shape on `JsonFile`; a CLI or MCP path opens with `open_read_only` |
| `burrow-core`: `no_network`; `burrow-tauri`: `navigation` | the app's no-network test calls the helpers, its own extra crate names through the `_with` forms |
| Style base: `motion.css`, `metrics.css`, `base.css`, `controls.css`, `@layer burrow`, `PALETTE_TOKENS` | every app's palette rename; an app's own unlayered `:focus-visible` outline beats Burrow's layered rules, so it resets it on `.menu*` and `.popup-button` (Daybook); its element and global rules checked against Burrow's controls (they win); the look of each app's controls on the shared metrics (Hamster's taller buttons need overrides); an app whose chrome scales with its text size sets `--px` once (`calc(1rem / 14)` for a 14px root; the divisor is the app's base size) instead of restating metrics in rem |
| Overlays: registry, `Modal`, `confirm`, `Popover`, toasts, `TooltipHost`, `ErrorBoundary`, `useWindowErrors` | Hamster's PDF cut-outs through `useOverlays()`; a scrim press cancels every sheet unless it passes `dismissOnScrim={false}` |
| Menus: state, `MenuHost`, `PopUpButton`; `SegmentedControl` | a button's menu starts on its checked row; Hamster's `Segmented` call sites |
| Scroll boxes: `.scroller--x`, `.scroller--bare`, `scrollRuleProblems` | every selector with its own `overflow: auto` moves to the class in markup; Launcher drops `scrollbar-gutter`; tab bars use the bare variant |
| `attributes` (`data-*`), `Modal` `variant`, `useApiResult`, `useAutosave` | an app's automation anchors (DataBee's and Daybook's Stage) move into `attributes` on the component, per option on `PopUpButton` and `SegmentedControl`; inside `confirm()` and `prompt()` sheets the buttons are found within the sheet's attributes; Settings rows by `data-anchor`, pages by `data-page`. DataBee's `panel` and `bare` sheets take `variant`. `useApiResult` takes the app's `toAppError` as `toError`; `useAutosave`'s `onError` gets what was thrown, and a draft typed into without a pause saves with `maxWaitMs` |
| Links and outside input | a link or a page that may only run navigating commands marks them with bus `meta` (`Spec::with`) and checks `bus.info(id)` before `start`; the bus itself needs no caller argument for that |
| Shell pieces: `Sidebar`, `Splitter`, `ShortcutsDialog`, `prompt`, `useDebounced`, `setFocusFallback` | Hamster's profile switcher and Daybook's Slack status go into the sidebar's `footer`; DataBee's splitter swaps with its Stage anchor in `attributes`; Launcher sets its list as the focus fallback |
| `burrow-core`: `lenient`, `pending`, `launch`, `paths`, key labels, the store's repair variants, bus `meta` and `guard`; `useLaunchEvents` | each app's launch listener becomes `useLaunchEvents` with its `listen`, `launch_listen` and handler, and Rust holds the queue from `on_page_load`; an app whose events need loaded settings awaits them in `handle`, which runs one event at a time; its `launch.rs` keeps its message enum and its emit; Rust key labels become `binding_label` |
| `burrow-tauri`: submenus and refills, paused keys, `Plan::shortcuts`, `settings_window`, `autostart`, `dev`, `fromMenuBar` | the env prefix and window labels are the app's; each app's `page_command` listener and notification handler pass `fromMenuBar`; an app that places Settings itself (Daybook, on the screen with the pointer) calls `prepare`, moves the window and shows it; an app whose debug build toggles launch at login registers `plugin_with_debug_agent`; in a running app: the first `?page=` open |
| `burrow-core`: `task`; `burrow-tauri`: `task` | DataBee's `supervise.rs` becomes `burrow_tauri::task::supervise` (its delay stays one second); TimeTracker's tracker loop keeps its `recover` call and then awaits `restart_on_panic("tracker", 5 s, …)`, which now restarts on a panic only, not on a cancelled run |
| `burrow-core`: `error` (`Classified`, `from_burrow_errors!`) | the `From` impls for Burrow's errors become one mapping function and one macro line |
| `InlineText`, `timeAgo` and `shortWhen`, `createRequestHelpers` | Launcher's `InlineText` swaps for Burrow's; an app's request helpers become `createRequestHelpers` with its error mapping |
| `useAutoGrow`, `useListKeys`, `visit`/`stepBack`/`stepForward`, `@burrow/ui/testing` | an app's own copies swap as is; every app's `apiMock.ts` keeps its defaults and wraps them in `mockApi`, its event plumbing becomes one `createEventHub` |
| `burrow-core`: `secrets`, `process`, `status` | `Secret`'s `Debug` prints `Secret(…)` (Daybook's tests that expect `***` change) and `SecretStore` answers `SecretError` (one `from_burrow_errors!` entry); Daybook's and Launcher's runners become `Run`: Launcher's interleaved output is `Output.combined`, its `copy` is `.stdin(bytes)`, its timeout output is `TimedOut.output` (its `spawn`/`open` port stays on top); Daybook's `watch --json` child is `Run::start` |
| `@burrow/ui/markdown`: `MarkdownEditor` | Daybook's `MarkdownEditor` and Hamster's `NotesEditor` go with their `markdown.ts`; Daybook passes its colored highlight and the `documentKey` it has; Hamster passes `keys={{ underline: "Mod-u" }}` and its cover-break line marker as `extensions`, and its frame stays in its CSS; Daybook's todos become clickable unless it passes `clickableTasks={false}`; a CSP with `style-src-elem 'self'` passes `cspNonce`. Taskboard's comment field passes `keys={{ link: "Mod-k" }}` and `mentions` |
| `burrow-core` `watch` (feature `watch`) | Daybook's `vault/watch.rs` `FolderWatch` and Claude Manager's `environment/watcher.rs` `debounce` go; Daybook passes `is_note` as `accept`, Claude Manager `WatchPlan::is_relevant` and ignores the paths; both drop their own `notify` dependency |
| `burrow-tauri` `window` | Each app's `window/mod.rs` keeps its own `close_requested` (Settings, unsaved changes) and calls `MainWindow`'s `show`, `hide` and `run_page_command`; TimeTracker keeps its page target and `hide_to_menu_bar`, Launcher its `set_dock_icon`; `events.rs` drops `WINDOW_OPENED_EVENT` and `PAGE_COMMAND_EVENT` |
| `burrow-tauri` `menu`: `Item::key_of`, `MenuBar::tray` | TimeTracker's `BORROWED_KEYS` and DataBee's `fallback_for` items become `.key_of(lender)` (DataBee's `MenuSlot::Shares` stays: one item running several commands is its own model); TimeTracker's and Daybook's tray menus become a `MenuSpec` shown through `MenuBar::tray(id)` with the feature `tray`, the ticking label a planned label that changes in place, the tray title still set by the app; Launcher's rebuild-on-change tray does the same |
| `paths::tilde_in`, `CliLink::of_build`, `askedConfirmation`/`askedPrompt`/`shownMenu` | Launcher's `paths.rs` `tilde_in` goes for Burrow's; Launcher's, TimeTracker's and Claude Manager's command rows read `CliLink::of_build` (`NotApplicable` is the debug row; Claude Manager's own `CliLink` enum and `cli_link` go, its page maps Burrow's states); Launcher's dev hooks (`window.launcher`) reach the open toasts, menu and questions through `shownToasts`, `shownMenu`, `askedConfirmation` and `askedPrompt` |
| `InlineText` refusal, `Palette.runsModifiedReturn` | TimeTracker's tag rename returns its reason from `onSave` instead of closing and toasting; a palette whose ⌘↩ should wait for the rows like ↩ sets `runsModifiedReturn` and runs ⌘↩ in `onRun` by the event's keys |
| `fs::write_new`, `lock::ClearOnDrop` | Daybook's `vault/writer.rs` `write_new` and `lock.rs` `ClearOnDrop` go for Burrow's; Claude Manager's `history/store.rs` `write_synced` becomes `write_new(path, bytes, 0o600)` |
| Panel view parts (`PanelInput`, `PanelPrompt`, `PanelList`/`PanelOption`/`PanelCaption`, `PanelFooter`, `useTabTrap`), `SegmentedControl.keepFocus` | Daybook's `windows/panel/parts/` `PanelInput`, `PanelList`, `PanelFooter`, `PanelSegmented` and `lib/useTabTrap.ts` go: `PanelOption`'s `number`/`icon` become `lead`, `SectionHeader` is `PanelCaption`, `PanelKey` caps are `.keycap`, `ESCAPE_HINT`/`CLOSE_HINT` become literal hints, `PanelSegmented` is `SegmentedControl keepFocus`; its `PaletteView` becomes `Palette variant="panel"` keyed by the session (the loading ↩ and the prefix buttons are the palette's), the tint selection sets `--palette-highlight` on the panel window. `PanelChoices`, `ProjectKeys` and `CurrentMarker` stay. The views take the palette's metrics (`--palette-*` tokens): compare each view in the running panel. Launcher's palette is unchanged; TimeTracker's timer and away windows are forms and keep their look |

## What stays in the apps

- Tied to one app, replaced, or too small to share: Hamster's `write_private_file` and `write_file_atomically` wrappers, the one-line folder reveals.
- The error core: the apps share only three kinds and a ten-line serializer, and the generated TypeScript
  type must stay in each app, so each keeps its `AppError` and maps Burrow's errors into it with one function
  (`from_burrow_errors!`).
- Hamster's `tr!` translations and `journal.jsonl`, `money.rs` and PDFKit; every app's domain pages, IPC
  message variants, commands and menus; the window shells beyond sidebar, main area and the root hosts.
- **Cosy Mummel** is a SwiftUI shell over synchronous Rust, so `@burrow/ui` and `burrow-tauri` do not apply
  and it shares the design language and the plugin only. Of `burrow-core`, `lock` and `create_private_dir`
  drop in. The rest would need what no other app needs: a server and a bus without an async runtime, a 1 MB
  message limit, a JSON save that keeps unknown keys, a streaming atomic write. It keeps its own.
