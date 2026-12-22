# Catalog log

Every change, newest first: date, what changed, the app it came from.

- 2026-12-22: Process: before a release, `burrow:clean-up-code` runs on the diff since the last tag (template
  `ship-step` step 1, which releases at step 7), so commits made outside `ship-step` get cleaned too. From
  the owner's request in Burrow.
- 2026-12-22: hardening.md, busy flags: the reference names `ClearOnDrop::try_begin`, which sets the flag and
  guards it in one step (the `swap` plus guard DataBee and Daybook write by hand). From Burrow.
- 2026-12-22: ux.md Stable controls: push buttons show no hover, the default action is the only filled
  button and a destructive one is red text, also in sheets at the regular height. From Burrow's review of the
  apps' button overrides (DataBee and Hamster tinted and filled, Launcher and Claude Manager made sheet
  buttons taller); `.spacer`, `.grow-text` and the skeleton moved into `@burrow/ui`.
- 2026-12-22: menus-in-the-page: a menu row that does what a command does is built from that command
  (`@burrow/ui` `itemCommands`), the row shows its key, and a title is written once. From Launcher, whose
  right-click menu had lost Open Database; Claude Manager, Hamster and DataBee had the same drift.
- 2026-12-22: keyboard-first: shortcuts save one edit per action, applied in Rust in one write (no
  whole-map replace), and a shifted digit or punctuation key with ⌘ or ⌃ is named by its key. From the
  owner's decisions in Burrow's library review (two windows overwrote each other; ⇧⌘. never matched).
- 2026-12-22: motion-and-stable-controls and ux.md: `.motion-off` and `window-blurred` are the attributes
  `data-motion-off` and `data-window-blurred`, as `@burrow/ui` 0.14 sets them (ADR 0010). From Burrow.
- 2026-12-22: ux.md → Overlays: a sheet no longer closes on a scrim press by default (Burrow's `Modal`
  `dismissOnScrim` defaults to false); popovers, menus and the palette still close on an outside press; a
  toast's time stands still while it is read. From the owner's decision in Burrow's library review.
- 2026-12-22: SKILL.md (Working with the apps) and upgrade.md (modules step): look a piece up by task in
  Burrow's `docs/ui.md` → Before you build it before building it, and find an app's copies of Burrow exports
  by walking that index. From Burrow's library review: apps rebuilt `timeFromNow`, `ACCENT_HUES`,
  `withBinding`, `InlineAlert`, `SwitchInput` and `textSizeCommands`, which Burrow exports.
- 2026-12-20: hardening.md, every-debounce-has-a-maximum-wait: the reference names `burrow-core`
  `watch::FolderWatch::start` (`MAX_WAIT`), which Daybook now uses, instead of its gone `vault/watch.rs`.
  From Daybook.
- 2026-12-20: template rule agents.md and the Process entry: every subagent names its model (haiku to run
  and distill, sonnet to write and judge, opus only with a reason), app-written agents and ad-hoc spawns
  included; forks only when the whole conversation is needed. From Squish Party, whose general-purpose,
  fork, Explore and art-director runs all inherited Opus.
- 2026-12-16: hardening.md helper table: the rows for the instance lock and connection cap, `JsonStore`, the
  process helper, the query client, `useApiResult`, `invalidate`/`refreshed`/`catchUpOnShow`, the page keys
  and `isDocumentVisible` name Burrow's export instead of an app's copy; closing-keeps-running names
  `LaunchQueue` and `useLaunchEvents`, not `take_launch_events`. From Burrow's library audit.
- 2026-12-15: hand checks removed: the `hand-checks.md` template is gone, and plan.md, upgrade.md, align.md, the
  process entry, the ship-step template and the change-requests skill no longer keep or report a list of
  checks by hand or of what tests alone covered. Each plan's last step checks the changes in the running debug
  app. From the owner: the file went unread and added noise.
- 2026-12-15: app-identity: the tint keeps the surface's lightness (`oklch(from var(--app-hue) L calc(c * p)
  h)`) instead of `color-mix`, which lifted the dark sidebar and dropped indigo below 3:1; the reference is
  Daybook (DY ADR 0060). apps.md: Claude Manager's hue is pink.
- 2026-12-15: usage-log: a command is recorded by the id the bus registered it under
  (`CommandBus::registered_id`, `UsageLog::name_commands_by`); Daybook's `mode:<context>` and Claude
  Manager's `switch:<path>` carried the owner's words in the second segment.

- 2026-12-15: usage-log: the reference is Burrow's writer, moved in from Taskboard; `overlay` records the
  kind opening or closing (the overlay registry knows no name or way of closing); recording cleans every
  text field itself; a call is a no-op while no log is managed. The debug build's own folder is its log
  folder.

- 2026-12-15: hardening.md: the busy-flag drop guard's reference is `burrow-core` `lock::ClearOnDrop`, moved
  in from Daybook.

- 2026-12-15: rust-owns-the-logic: what the page needs on hover comes computed with the data it renders
  (TimeTracker's hover links, computed in the page to avoid per-hover IPC).

- 2026-12-15: the `clean-up-code` skill left the templates for the plugin (`burrow:clean-up-code`); the
  ship-step and commits templates and the process entry's Skills line call it there. Six apps carried the
  same copy.
- 2026-12-15: from Daybook's 0.8.0 feedback: outbound-action-log gains Options (a viewer, TB; a rotated log
  file, DY ADR 0049); json-stores-repair-on-load says a file that cannot be moved aside is never saved over
  and the app tells the owner when a file it set up was moved aside (`load_reported`);
  links-navigate-and-prefill logs an unknown link action by its kind only; hardened-runtime's CodeMirror
  option names `@burrow/ui/markdown` and why its nonce does not apply in Tauri.
- 2026-12-15: new usage-log (Security and network): every app records interaction events (launch, windows,
  views, commands with how they came, overlays, error kinds) without content into monthly JSONL in its log
  folder, with a Settings switch. From the owner, to review usage patterns across the apps.
- 2026-12-15: new app-identity (Look): every app has a signature hue (`--app-hue`, `apps.md` → Signature
  hues) that tints its sidebar and Settings page list; ux.md → Tokens says so. From the owner: Daybook,
  Launcher and TimeTracker looked alike at first glance.
- 2026-12-09: new `scripts/` with `drift.ts` (lists each template file as missing, same or differs in an
  app, names filled in, free text taken as the app's) and `unused-commands.ts` (registered Tauri commands no
  page code names); align.md steps 3 and 4 and SKILL.md → Files run them. From Burrow's roadmap (the
  template drift check, the command caller check); Hamster's `pdf_view_visible` is the first finding.
- 2026-12-05: ux.md → metrics: `--px` is `calc(1rem / <base size>)`, the divisor being the app's root size
  (`14` for 14px, `13` for 13px), not a fixed 14. From Daybook's adoption feedback.
- 2026-12-04: adoption and upgrade process (upgrade.md, align.md, SKILL.md, decisions.md → Plan, template
  rule plan.md, new template `docs/plan/hand-checks.md`, template adapting.md → Family catalog): the align
  audit is step 1 of every adoption and upgrade, its gaps become plan steps; the `log.md` entries after the
  app's recorded alignment date are each a check; the plan runs in phases (pin the tag in step 1, hardening,
  process files and the ADR rule, modules, look with variations recorded, docs, hand checks); the app stays
  on its tag and a release that lands meanwhile waits for the next upgrade; an adoption or upgrade folds all
  supersede chains at once, otherwise a chain folds when its decision next changes. From TimeTracker, whose
  adoption needed a second pass after following module docs only.
- 2026-12-04: logs-carry-no-content: state that can log at startup (`AppState`, a store moving a broken file
  aside) opens inside `burrow_tauri::log::after_logging`, never before `tauri::Builder`, where its warnings
  reach no log. Template architecture.md says so. From Claude Manager.
- 2026-12-04: ux.md → Stable controls and template rule stable-controls.md: hovering never moves anything
  (color only, never layout, scroll position or order); `useListGlide` measures rows relative to the list's
  scroll position; the template rule names `useGlide`, `useListGlide`, `useHeightGlide` and `usePresence`.
  From Claude Manager.
- 2026-12-04: ux.md corrected against `@burrow/ui`: Menus by token (`--radius-lg`, `--menu-row-h`,
  `--radius-sm`, disabled `--text-muted`; `--text-faint` is no contract token), menu rows in the 6px radius
  group, Settings by its real tokens (`--settings-nav-bg`, `--settings-bg`, `--settings-group-fill`,
  `--settings-current`, `--settings-current-text`), Motion without the nonexistent `Disclosure`, the `--px`
  unit for apps whose chrome scales with text size. decisions.md motion-and-stable-controls and new-app.md
  point at `@burrow/ui`'s motion hooks and `motion.css` instead of app files. From TimeTracker and Claude
  Manager.
- 2026-12-04: templates (B28 from Claude Manager): architecture.md gains a Burrow section and names
  `LaunchQueue`, `useLaunchEvents` and `burrow_tauri::navigation::guard` instead of `take_launch_events` and
  `window/navigation.rs`; links run only navigating commands (also template CLAUDE.md); testing.md lists
  `stop-app.sh` and drops "a temp database"; adapting.md drops the Keychain note without secrets;
  `app-pids.sh` matches the bundle binary with any arguments (`show <day>`) minus the CLI client
  subcommands, and ship-step's launch note follows.

- 2026-12-02: new mode `upgrade` (`upgrade.md`, SKILL.md): an app moves to a newer Burrow tag by the
  changelog's Migration and Behavior changes, on the local checkout, pinning the tag in the last step.
- 2026-12-02: who changes the catalog (record.md, SKILL.md, decisions.md header, ship-step item 8,
  new-app.md): a Burrow session applies its recommendation, logs it and reports afterwards; the owner is no
  approval step (the owner, 2026-12-02). App sessions name candidates instead of asking.

- 2026-12-02: align.md: a template file the app lacks counts as a difference; the process phase gives each
  differing process file an outcome, upgrade or confirm (the owner keeps it, an ADR records why). Approved
  by the owner.
- 2026-12-02: align.md → Audit: an app whose ADRs are never edited takes the template's rule and folds each
  supersede chain into one record when its decision next changes. Approved by the owner.
- 2026-12-02: the plan folder: new template rule `.claude/rules/plan.md` (README with steps PENDING →
  WORKING → DONE, one file per open step deleted when DONE, `review.md` for the owner, `input/` for specs
  and mockups, emptied when the plan ends); templates CLAUDE.md and ship-step, decisions.md → Plan,
  new-app.md and align.md write the plan that way instead of `steps.md` and dated reports. Approved by the
  owner.
- 2026-12-02: ux.md → Overlays: a press on the scrim cancels every sheet; a sheet that must stay until it is
  answered opts out (before: only sheets without input worth keeping closed). The owner's decision, from the
  Taskboard adoption. Approved by the owner.
- 2026-12-02: templates (CLAUDE.md, rules/commits.md) and decisions.md → Plan: every step ends in a commit
  and stands on its own so any session can pick it up; one session may do several steps in a row (it read as
  one step per session). Approved by the owner.
- 2026-12-02: ux.md, drift between the seven apps, decided under the standing instruction for Burrow's
  second round: every scroll box is `.scroller` or one of its two variants (raw `overflow` rules in six apps);
  a toast's time runs only while the window shows (Launcher, Claude Manager); the palette's check sits at the
  row's end beside the icon and "No results" needs a typed query (Claude Manager, Launcher; Daybook showed it
  at once); the Shortcuts page's filter, slots, one reassign question (two wordings before) and resting menu
  keys while recording (Launcher, Claude Manager, Daybook); the Appearance page's rows; an override a menu
  item cannot carry stays the command's key and shows after the label (DataBee; Launcher fell back to the
  default).

- 2026-12-01: ux.md, drift decided under the standing instruction: a menu's highlighted row is filled with the
  accent (TimeTracker; the others used a grey hover), as macOS menus do; a sheet closes on a click beside it
  only where it holds no input worth keeping (Hamster; Taskboard and TimeTracker closed every sheet).
- 2026-12-01: References point at Burrow for what it now ships (bus, instance and socket, menu bar, key
  bindings and their store, log setup, page commands, palette, settings kit, theme, query helpers), under the
  catalog's reference rule. Drift decided under the standing instruction: appearance sets one `data-scheme`
  attribute (five apps) instead of content and sidebar tones (TimeTracker, Daybook); color-palettes names the
  shared stylesheets and BEM classes (three class conventions before).
- 2026-12-01: The owner's standing instruction: where the apps drift and no preference is recorded, the session
  working on Burrow picks the option, records it and reports it afterwards (`record.md` → Drift between apps).
- 2026-12-01: settings-window: a refused value stays in the field; keyboard-first and ux.md: modifiers in macOS
  order (⇧⌘K); drift between Taskboard, TimeTracker and Hamster, decided for Burrow's settings kit and chord
  functions under the instruction above.
- 2026-12-01: Cleanup after a full check against the seven apps: the log moved to `log.md`; per-app ADR
  numbers dropped (options name their apps, an app's ADR names the slug); references corrected and pointed at
  Burrow where it ships the code; entries point at `ux.md` and `hardening.md` instead of repeating them;
  template corrections and one sibling list in `apps.md`; Burrow folded into the new and align modes; `ux.md`
  Tokens points at Burrow's token contract; one ADR per decision, updated when it changes (was: never edited,
  a new record supersedes). Shown as eight commits, approved by the owner.
- 2026-11-27: After the first review round of all seven apps (`review-<app>.md`): new `hardening.md` (rules,
  checks, references, shared helpers, the review mode) and the template rule `robustness.md`; new entries
  main-thread-only-dispatches, idle-means-idle, links-navigate-and-prefill, logs-carry-no-content,
  tools-run-through-one-helper; additions to panics-unwind, small-feature-modules, one-write-path,
  commands-in-rust, cli-asks-the-running-app, storage, json-stores-repair-on-load, reads, undo,
  network-policy, secrets-in-keychain, untrusted-content, debug-build-on-demo-data,
  motion-and-stable-controls, keyboard-first, mcp-server, local-http-api and Process; Hamster and Claude
  Manager added to apps.md; Apps lines for Launcher, Hamster and Claude Manager from their founding ADRs;
  templates (CLAUDE.md, ship-step, architecture.md, app-pids.sh) and align/new-app follow. The owner asked
  for the update as a whole in the session; the single texts were not approved one by one.
- 2026-11-28: After the cross-app fix round (`review-family.md`; TB 1.27.1, DY 1.6.0, TT 1.6.0, LA 1.4.0, HA
  1.42.1, CM 1.6.0, DB committed and unreleased): references in hardening.md and the new entries point at
  the code as fixed; Process gained "Working across apps". Same standing as the entry above.
- 2026-11-28: notifications-must-stay (new), from Hamster ADR 0093, approved by the owner.
- 2026-11-12: settings-window and ux.md Settings: Status values copy on click, icons only for ok/warning/error, from
  Taskboard (commit "Copy Status values on click; drop info icons"), approved by the owner.
- 2026-11-12: Apps lines for DataBee ADRs 0040–0047; template launch.sh watches build.rs and capabilities;
  templates build only the .app (no .dmg), approved by the owner.
- 2026-11-12: settings-window: the `under` row gives way to the row itself; motion-and-stable-controls names
  `--motion-highlight` and `--motion-pulse`; template launch.sh counts the demo seed as source; Apps lines for
  TimeTracker ADRs 0048–0052; from TimeTracker, approved by the owner.
- 2026-11-12: menu-bar-updated-in-place (new), from Taskboard and Launcher, approved by the owner.
- 2026-11-12: Template CLAUDE.md lists scripts/stop-app.sh and the major-release approval, approved by the
  owner.
- 2026-11-12: sibling-apps-talk-through-the-cli: the output a sibling reads is a contract (tests, owner
  approval for breaking changes), also in ship-step step 7, from Launcher ADR 0047, approved by the owner.
- 2026-11-12: Launcher added to apps.md, approved by the owner.
- 2026-11-12: settings-window: the search finds every row (drift-tested index, two-line hits, accent wash);
  no headline repeats, from Launcher ADRs 0045/0046, approved by the owner.
- 2026-11-12: keyboard-first: Reassign instead of a warning; Reset only off the default; rows by where keys
  work, from Launcher ADRs 0032/0045, approved by the owner.
- 2026-11-12: appearance: option one palette per mode plus an accent, from Launcher ADR 0042, approved by the
  owner.
- 2026-11-12: ux.md Settings: inset group metrics, accent current page, search results, no repeated
  headlines, from Launcher ADRs 0042/0045/0046, approved by the owner.
- 2026-11-11: Process: Git setup turns commit signing off in the repo-local config (new-app step 2),
  from Taskboard, Daybook, TimeTracker and DataBee, approved by the owner.
- 2026-11-11: Process: quit the debug app after testing it (ship-step step 4 and the template), from
  Taskboard, approved by the owner.
- 2026-11-11: release-versions: a major bump needs the owner's approval; breaking changes are minor, from
  TimeTracker ADR 0047, approved by the owner.
- 2026-11-11: Added the Recommended kind; overlay-scrollbars and rust-formats-time-and-dates became
  Recommended (gutter exception by ADR; platform formatting, `Intl` allowed, no date library); `.motion-off`
  in motion-and-stable-controls (from TimeTracker); `docs/scopes.md` under network-policy (from Taskboard);
  clean-build template reads the package name from Cargo.toml (from TimeTracker); approved by the owner.
- 2026-11-11: Corrected references and Apps lines after the Daybook, Taskboard and TimeTracker dry runs
  (network-policy, menus-in-the-page, json-stores-repair-on-load, overlay-scrollbars, debug-build-on-demo-data,
  debug-hooks, one-write-path, sibling-apps-talk-through-the-cli, Apps notation, hardened-runtime CSP),
  approved by the owner.
- 2026-11-11: Catalog created from Taskboard, Daybook, TimeTracker and DataBee (owner asked for it).
