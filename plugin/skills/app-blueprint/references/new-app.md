# Mode: new app

Sets up a new app of the family. The first session lays the foundation (process files, config, docs, founding
ADRs, a step plan) and commits it; the code is then built step by step in later sessions, each finished with
`ship-step`, the way every app of the family was built. Don't try to write the whole skeleton in one go.

## 1. Interview

Ask with AskUserQuestion, recommended option first, at most four questions per call. Skip anything the owner
already said.

1. **Name and job**: display name (`Projects`), binary name (`projects`), env prefix (`PROJECTS`), a
   one-line description, and what the app does in a few sentences. Is there a spec or mockup to put into
   `docs/plan/input/`?
2. **Choice decisions** (`decisions.md` marks them *Choice*), each with the catalog's options:
   `storage`, `reads`, `appearance`, `network-policy`, `closing-keeps-running` (Dock or menu-bar app),
   `status-bar`, `undo`.
   Recommend from the job: an app that mirrors or records many rows → SQLite (rusqlite unless it needs
   async pools or a read-only side process, then sqlx); config-only → JSON. Pull-heavy UI → TanStack Query.
   One designed look → Automatic/Light/Dark.
3. **Optional capabilities** (multi-select): secrets in the Keychain, global shortcuts, extra windows or
   overlays (`native-window-layer`), local HTTP API, inline plugins, socket watch, outside writes as
   suggestions, outbound action log. **MCP server only if the owner asks for it explicitly**: some apps must
   not expose their data to AI tools.
4. **Siblings**: does it talk to another app of the family (through its CLI, `watch` or URL scheme)?

## 2. Prepare the folder

- The target is a new or empty folder (often under `~/Coding/Personal/`). If it holds files,
  list them and ask before touching anything.
- `git init` if it isn't a repository, then turn commit signing off for it:
  `git config --local commit.gpgsign false` and `git config --local user.signingkey ""` (catalog →
  Process → Git setup). Check `rustup` (keg-only: `/opt/homebrew/opt/rustup/bin`) and `bun`.
- Enable the plugin for this app only: `claude plugin install burrow@burrow --scope project` in the new
  folder (it writes `enabledPlugins` to `.claude/settings.json`, which is committed); never at user scope.
  Without the CLI in reach, write that key and ask the owner to run the command once.

## 3. Copy the templates

Copy everything under `templates/` (dotfiles included) into the folder, then replace the placeholders in all
copied files:

| Placeholder | Example |
|---|---|
| `__App__` | `Projects` |
| `__app__` | `projects` |
| `__APP__` | `PROJECTS` |
| `__BUNDLE_PREFIX__` | `com.philippstracker` |
| `__DESCRIPTION__` | the one-line description |
| `__AUTHOR__` | `git config user.name` and `<git config user.email>` of the folder |
| `{{adr:<slug>}}` | `ADR 0005`, after step 4 has numbered the ADRs |
| `__FILL: …__` | app-specific text the marker describes |

A binary name with a hyphen is no identifier: write the Rust lib name with `_` (`my_app_lib`) and the dev store
in camelCase (`window.myApp`) where the templates use `__app__` for them.

`scripts/dev/e2e.sh` and the README-screenshot script are not templates: their selectors and views are
app-specific. Copy Taskboard's in the step that builds the main window and adapt them.

Then adapt what the answers change: drop `security-framework` without secrets; add the storage crate
(`rusqlite` with `bundled`, or `sqlx` per the catalog); drop `@tanstack/react-query` without that reads
option; add `reqwest` (rustls) only with listed hosts; add Tauri plugins (`tray-icon`, `global-shortcut`,
`autostart`) only for chosen capabilities; add `entitlements.plist` only when the app needs one. `grep -rn
'__\|{{adr:'` must find nothing when done.

Burrow's code, once Burrow has a release tag (`git -C ../burrow describe --tags --abbrev=0`): `@burrow/ui` in
`package.json`, `burrow-core` and `burrow-tauri` in `src-tauri/Cargo.toml`, pinned to that tag as Burrow's
`docs/adopting.md` says. Without a tag, add none and note it in the step plan.

## 4. Founding ADRs

Write one ADR per adopted decision, in the order of `decisions.md` sections 1–9: every Core decision, each
Choice with the chosen option (naming the rejected options), each chosen Optional capability. Use the
template `docs/adr/0000-template.md` and delete it afterwards. Status: `Accepted (<date>). Inherited from the family catalog
(app-blueprint: <slug>).` Write the decision as it holds for this
app, not a copy of another app's wording. Fill `docs/adr/README.md`'s index. Then resolve every
`{{adr:<slug>}}` in the copied files to the new numbers (and link paths where the template links).

## 5. Docs and CLAUDE.md

- `CLAUDE.md`: the template's placeholders plus the app's intro (job, siblings, where the plan lives) and the
  Architecture lines for the chosen options.
- `docs/README.md`, `docs/architecture.md`, `docs/adapting.md`, `docs/testing.md`: from the templates; fill
  the Identity table (Release | Debug), Network hosts (or "None"), Platform-specific code.
- `docs/ux.md`: start from `references/ux.md` plus the app's window layout from the spec or mockup.
- `README.md` (what it does, install, CLI), `AGENTS.md` from the template, `LICENSE` (MIT, the author).

## 6. Step plan

Write the step plan into `docs/plan/` (gitignored) as `.claude/rules/plan.md` lays it out: `README.md` with
the numbered steps, each PENDING and each ending with `ship-step`, and one file per step. The founding
steps, then the app's features from the spec:

1. **Skeleton**: Tauri app that builds and launches (icons from `bun tauri icon <png>`); `lib.rs` identity consts with the config-contract
   tests; `error.rs`, `lock.rs`, `events.rs`, `state.rs`; single instance, socket and CLI (`status`, `show`,
   `quit`, debug `eval`); main window `visible: false` shown by Rust, close hides; navigation guard;
   `src/api/index.ts`, `apiMock.ts`, `boundary.test.ts`; `dev.rs` hooks; `bun run build:app` +
   `scripts/dev/launch.sh` work. The shared helpers of `hardening.md` §7 that the skeleton needs come with
   it: the atomic writer, `sanitize_log_text`, the `Finally` guard, the socket's caps and timeouts; commands
   are `async` from the first one that does I/O.
2. **Look and shell**: palettes and token tests, `theme.ts` for the chosen appearance, `base.css` with
   `.scroller`, `@burrow/ui`'s `motion.css` and motion hooks, `TooltipHost`, `Toasts`, `Modal`/`ConfirmSheet`, the main
   window layout, `scripts/dev/e2e.sh`.
3. **Commands**: the Rust bus, the menu bar from `MENUS`, the page key registry, the palette, the Settings
   window with search and the generic pages (Appearance, Shortcuts, Status, About). The page key handler
   carries the overlay, `repeat` and IME rules from the start; links only navigate.
4. **Data**: the chosen storage with its one write path and events, `JsonStore` (`update`, `update_async`, `open_read_only`), the
   demo seed on first debug launch, `dev seed`; fakes for every outside source. SQLite: `begin_write`, 0600
   files, the pragmas. TanStack Query: the `invalidate` that reruns a fetching query, one error handler.
   Later steps add the remaining helpers with their first use (the process helper, `useOneAtATime`,
   `useDocumentVisible`).
5. **First release**: `bun run release` signs, installs and tags; set the version to 1.0.0 when the owner
   calls it usable.

A module Burrow ships (its `docs/ui.md` and `docs/crates.md` list every export) is used from Burrow and wrapped
once in the app (`docs/adopting.md`), never copied. Everything else is copied from the reference the catalog
names (Taskboard first), keeping only what the app needs: strip anything specific to the source app (Jira,
vault, timers) instead of renaming it, and note the module in the step as a Burrow candidate.

## 7. Commit and hand over

- `git status`, stage by path, commit "Set up the project" (the owner's git identity; never push).
- Tell the owner: the agents, rules and skills in `.claude/` load when a Claude session starts in the new
  folder, so step 1 runs in a new session there. Name the founding ADRs, the step plan and the Burrow tag the app pins (or that it pins none yet).
- If the interview produced a decision that isn't in the catalog yet, name it as a catalog candidate for a
  Burrow session (`record.md`); never add it from the new app.
