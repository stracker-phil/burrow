# Roadmap

What moves into Burrow, from which app, in which order. Based on a survey of all seven apps (2026-12-01);
"Δ" is the number of changed lines between two copies. Paths are relative to each app's folder. A row moves
to **Done** with the release it ships in; [extracting.md](extracting.md) is the procedure.

## Decisions

Settled by the owner on 2026-12-01 after the survey of Hamster, TimeTracker and Taskboard. D1, D2 and D5
still need their catalog entries (`record` mode, the owner's yes to the exact text).

| # | Decision | Settled as |
|---|---|---|
| D1 | One token vocabulary | Every app renames its palette to the contract below; no alias files. The names are lineage A's (the ones `ux.md` lists) plus lineage B's unprefixed control names. |
| D2 | One CSS class convention | BEM with the majority's block names and no bare state classes: `.btn--primary`, `.icon-btn--tiny`, `.input`, `.segmented`, `.menu__item`, `.toast__title`, `.toast--error`, `.settings-row__text`, `.keycap`. |
| D3 | Texts in shared UI | English defaults with a `texts` prop (ADR 0007). Hamster passes its catalog's texts; a component never clones a `texts` object, so getters keep working. |
| D4 | One Switch pattern | `<input type="checkbox" role="switch">` with a label, as the three Settings kits already have it. |
| D5 | One command bus | The generic bus of Taskboard and TimeTracker, with a type parameter for titles so Hamster keeps "a missing translation does not compile"; Hamster moves onto it. |
| D6 | One query error policy | Open: toast unless `meta.quiet` (Hamster) or only with `meta.failure` (Taskboard, TimeTracker). Blocks the query helpers only. |

### The token contract (D1)

| Group | Tokens |
|---|---|
| Text | `--text`, `--text-strong`, `--text-secondary`, `--text-muted`, `--text-on-accent`, `--danger-text`, `--positive-text` |
| Surfaces | `--panel-bg`, `--fill-subtle`, `--fill-hover`, `--fill-pressed`, `--scrim`, `--tooltip-bg`, `--tooltip-text`, `--tooltip-border` |
| Controls | `--control`, `--control-pressed`, `--control-shadow`, `--field`, `--field-line`, `--knob` |
| Lines | `--border`, `--hairline` |
| Accent | `--accent`, `--accent-text`, `--focus-ring-color` (new: `--focus-ring` is a color in one lineage and a whole shadow in the other) |
| Shadows | `--shadow-popover`, `--shadow-raised` |
| Type | `--font-ui`, `--font-mono` |
| Motion | the tokens of `motion.css`, which Burrow owns |
| Metrics | control heights, radii and paddings as tokens with px defaults, added per component; TimeTracker sets them in rem so its Text size setting keeps scaling |

The exact names of the three tooltip tokens and of the metric tokens are fixed when the first component
that uses them moves in.

## This round: Burrow first

The owner chose to fill Burrow before any app adopts (2026-12-01), a one-time exception to ADR 0008's
"the reference app adopts in the same piece of work": every module below lands here with its tests and its
playground section, and the three apps adopt afterwards, each in its own session, from a pushed tag. What
that leaves unproven until then is listed per module under **Done → Not yet proven in an app**.

Order of work (each row is one or more commits):

| # | Step | Modules |
|---|---|---|
| 1 | Rust without design questions | `lock`, `log_text`, `fs` (private folder, atomic write), `json_file`, `test_util`; then the navigation guard, the no-network check |
| 2 | Pure TypeScript | `rank`, menu `placement`, `contrast`, chord functions, `documentVisible`, `windowFocus`, `nativeMenu` |
| 3 | Style base | `motion.css`, metrics, base and control classes on the token contract; the playground's own palette; a "no color literal" check |
| 4 | Hooks | `motion.ts`, `useDebounced`, `useAutoGrow`, `useWindowErrors` |
| 5 | Overlays | `TooltipHost`, `ErrorBoundary`, `Modal` with the sheet stack, `ConfirmSheet`, `Popover`, toasts |
| 6 | Menus | menu state, `MenuHost`, `MenuPanel`, `PopUpButton`, `SegmentedControl` |
| 7 | Settings kit | window shell with drill-down, controls, fields, registry and search, `ShortcutRecorder`, status values |
| 8 | Commands on the page | registry, scopes, key dispatch, the palette shell and its key hook |
| 9 | Rust with tokio | IPC client and server, `instance`, `JsonStore`, the command bus (ADR needed: tokio in `burrow-core`) |
| 10 | Plugin | the generic agents and `clean-up-code` in the plugin, the upgrade mode, the template drift check |

### What each app does when it adopts

| | Hamster | TimeTracker | Taskboard |
|---|---|---|---|
| Palette (D1) | few renames; add `--control`, `--field`, `--knob`, `--focus-ring-color` | 28 names, about 270 `var()` uses | drop the `--settings-` prefix; add `--focus-ring-color` |
| Classes (D2) | `field` → `input`, `kbd` → `keycap` | `btn-x` → `btn--x`, bare state classes | `btn-x` → `btn--x`, bare state classes |
| Texts (D3) | passes `useT()` texts in every wrapper | none (English defaults) | none |
| Menus | `texts`, `onOverlay` for the PDF view, the store fields go | the slice goes; passes `keyboardOpened` | the slice goes |
| Settings | reshape `Segmented` call sites, pass texts | page-props wrapper, ranker change | mechanical |
| Commands (D5) | `commands/`, `menu/` and the keybindings file move to the bus | union of bus extensions | union of bus extensions |

## Survey: copies that already agree

Little or no behavior to settle; each needs only the app couplings cut out.

| Module | Copies | Base | Notes |
|---|---|---|---|
| `TooltipHost` | Hamster, Taskboard, Daybook, Launcher, Claude Manager identical apart from Hamster's `useCoversPdf`; TimeTracker a refactor; DataBee adds command bindings | Hamster `src/components/TooltipHost.tsx` | `onOverlay` callback for Hamster's PDF view |
| `rank` (fuzzy ranking) | 6 apps within Δ15; TimeTracker a different algorithm | Hamster `src/lib/rank.ts` (adds `matching()`) | pure, no UI |
| Menu `placement` | Taskboard = Daybook = Launcher = Claude Manager; TimeTracker 2 constants; Hamster a subset | Taskboard `src/components/menu/placement.ts` | includes `beside` for submenus |
| `contrast` (WCAG audit) | Hamster = Taskboard = Launcher = Claude Manager (Δ0) | any of them | lineage B adds oklch helpers |
| `ErrorBoundary` | Taskboard, Daybook, TimeTracker, DataBee within Δ8; Hamster with i18n | Taskboard `src/components/ErrorBoundary.tsx` | log and "open log folder" as callbacks |
| `SegmentedControl` | Taskboard, Daybook (Δ2), TimeTracker, Launcher | Taskboard `src/components/SegmentedControl.tsx` | |
| `lock` (poison-tolerant locks) | all 7, Δ0–6 | Taskboard `src-tauri/src/lock.rs` | Daybook adds `ClearOnDrop` |
| `window/navigation` | all 7, Δ4–20 | Taskboard `src-tauri/src/window/navigation.rs` | |
| IPC client and server, `instance` | Hamster, Taskboard, Launcher, Claude Manager within Δ16; Daybook, DataBee one file; TimeTracker drifted | Taskboard `src-tauri/src/ipc/`, `instance.rs` | generic over the message enum; a fix to the single-instance handshake then lands in every app at once |
| No-network test | four variants | TimeTracker / Claude Manager `cargo tree` test | one helper taking the banned-crate list |
| `pending`, `autostart`, `json_store`, `keybindings` store | near-copies in 3–4 apps each | Daybook / TimeTracker | |

## Survey: same idea, needs one design

| Module | Today | Direction |
|---|---|---|
| Menu (host, panel, PopUpButton, keys) | three families: Taskboard line (submenus, search field, BEM), Hamster (flat, `keys.ts`), DataBee (no store, no IME check) | Taskboard's as base, plus Hamster's start on the checked row and swallowed Space keyup |
| Modal and `ConfirmSheet` | four Escape behaviours; Daybook, DataBee and Launcher close every sheet at once | Hamster's sheet stack, `layerOpen` callback, `safe` confirm |
| Popover | Hamster ≈ Taskboard inline; Launcher portaled `open` API; TimeTracker a Modal variant | Taskboard's flip-aware inline popover |
| Toasts | Launcher = Claude Manager; Taskboard ≈ TimeTracker; Hamster keeps slots while hovered; DataBee has no action | Hamster's slot keeping plus Launcher's paused timer while hidden |
| **Command palette** | 7 implementations, 4 layouts, 3 rankers, 3 ways to handle Return before results arrive (DataBee runs stale results) | one palette shell (input, sections, key caps, footer, prefixes) with the content as data from the app; one key hook that queues Return until results arrive |
| Settings window kit | all 7 share the `settings-*` skeleton and `searchSettings`; page registry within Δ43–94; Hamster static pages with drill-down | window, Group/Row/Switch/Segmented, the runtime page registry with drill-down and aliases |
| Generic settings pages | About, Shortcuts with recorder, Appearance, Privacy, Status everywhere; Launcher ≈ Claude Manager | shared pages filled by the app |
| Theme, base CSS, motion | `theme.ts` and `base.css` shared within lineage A; `motion.ts` in 5 apps | after D1 and D2 |
| Query client | `meta.quiet` vs `meta.failure`; three invalidation styles | after D6; the invalidation map stays per app |
| Keyboard helpers | `isTypingTarget` / `isTextInput`, layer checks, J/K row walking, scroll memory under different names | one module |
| Command bus, menu bar | see D5 | after D5 |
| Error core | same `{kind, message, field?}` contract, different kind sets | core kinds and serializer; apps add kinds |
| `json_file` (atomic write) | all 7, Δ84–316 | one writer with the union of the safe extras |
| Window frame persistence | Launcher only | `burrow-tauri`, then every app |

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

| Module | In | Not yet proven in an app |
|---|---|---|
| `burrow-core`: `lock`, `fs`, `json_file`, `log_text`, `test_util` | Unreleased | each app's `From<SaveError> for AppError` (Hamster translates the unreadable-file message); Hamster's two writer wrappers stay in Hamster on top of `write_atomic` |
