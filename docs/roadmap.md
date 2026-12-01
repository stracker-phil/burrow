# Roadmap

What moves into Burrow, from which app, in which order. Based on a survey of all seven apps (2026-12-01);
"Δ" is the number of changed lines between two copies. Paths are relative to each app's folder. A row moves
to **Done** with the release it ships in; [extracting.md](extracting.md) is the procedure.

## Open decisions

These block the rows that depend on them. Each is the owner's call and is recorded in the catalog
(`record` mode) before code moves.

| # | Decision | Options found | Blocks |
|---|---|---|---|
| D1 | One token vocabulary | Lineage A (Hamster, Taskboard, Launcher, Claude Manager: ~30 shared names such as `--accent`, `--text-secondary`, `--panel-bg`, one light/dark scheme) or lineage B (Daybook, TimeTracker, DataBee: `--bg`, `--chrome`, `--fill`, separate content and sidebar schemes) | every styled component, theme |
| D2 | One CSS class convention | `.btn--primary`, `.toast__title`, `.menu-row` (Hamster) / `.btn-primary`, `.menu__item` (most siblings) / `.menu-caption` (DataBee) | every styled component |
| D3 | Texts in shared UI | English defaults with a `texts` prop (proposed in ADR 0007) or a string table | confirmed by ADR 0007 unless the owner objects |
| D4 | One Switch pattern | `aria-pressed` button (Taskboard), checkbox with `role=switch` (Launcher), button with `role=switch` (Claude Manager), Settings `Switch`/`SwitchInput` | Switch, settings kit |
| D5 | One command bus shape | generic `CommandBus<H>` with a `Spec` builder (six apps, Taskboard canonical) or Hamster's static bilingual table | bus, menu bar, palette data |
| D6 | One query error policy | `meta.quiet` (Hamster, Launcher, Claude Manager) or `meta.failure` labels (Taskboard, TimeTracker) | query client |

## Wave 1: copies that already agree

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

## Wave 2: same idea, needs one design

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

Nothing yet.
