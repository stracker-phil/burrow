# Changelog

One entry per release, newest first. Every change an app must make to upgrade is listed under
**Migration**, as steps an agent can follow ([docs/releasing.md](docs/releasing.md)). Work since the last
release collects under **Unreleased**.

## Unreleased

### Migration

None yet.

## 0.2.0 (2026-12-02)

- The repository: plugin and marketplace, the `@burrow/ui` package and the two crates as empty scaffolds,
  docs and ADRs 0001–0008.
- The `app-blueprint` skill, catalog and templates moved in from the user-level skill, unchanged apart from
  the apps' folder written as `~/Coding/Personal/`.
- The plugin is enabled per app at project scope; `docs/new-app.md` sets up a new app on Burrow.

- `burrow-core`: `lock` (poison-tolerant `lock_unpoisoned`, `read_unpoisoned`, `write_unpoisoned`), `fs`
  (`create_private_dir`, `write_atomic`), `json_file` (`JsonFile`, `SaveError`), `log_text`
  (`sanitize_log_text`) and, behind the `test-util` feature, `test_util::temp_config_dir`.

- `burrow-core`: `no_network` (`declared_network_dependencies`, `resolved_network_crates`, `NETWORK_CRATES`).
- `burrow-tauri`: `navigation` (`guard`, `is_app_page`).
- `burrow-core`: `json_store` (`JsonStore` with `update`, `update_async`, `open_read_only`), `JsonFile::read_only`
  and `SaveError::ReadOnly`; tokio enters `burrow-core` for `update_async` (ADR 0005).
- `burrow-core`: `instance` (`forward_or_lock`, `lock`) and `ipc` (`bind`, `serve`, `Handler`, `try_forward`,
  `request`, `open_request`): one instance per app and its CLI over a Unix socket.
- `burrow-core`: `bus` (`CommandBus<H, E, T>`, `Command`, families, `BusError`, `CommandStatus`).
- `burrow-tauri`: `menu` (`MenuSpec`, `plan`, `Plan::update_from`, `MenuBar`, `accelerator`): the menu bar from
  a table, updated in place and rebuilt only when items or keys change.
- `burrow-core`: `keys` (`Chord`, `normalize`, `KeyOverrides`), `keybindings` (`KeybindingsStore`, `KeyEdit`,
  `KeyDefaults`, `holders`) and `log_dir::prepare`; `burrow-tauri`: `log` (`private_log_dir`, `log_plugin`,
  `init_logging`, `log_builder`).
- `@burrow/ui` styles: `@burrow/ui/styles.css` (motion, metrics, base, controls and every component's
  stylesheet), the token contract `PALETTE_TOKENS`, BEM classes (ADR 0010).
- `@burrow/ui` overlays: `Modal`, `confirm` with `ConfirmHost` and `ConfirmSheet`, `Popover`, `toast` with
  `Toasts`, `TooltipHost`, `ErrorBoundary`, `useWindowErrors`, and the overlay registry (`useOverlay`,
  `isTopOverlay`, `overlayTakesKeys`, `useOverlays`) (ADR 0009).
- `@burrow/ui` menus: `openMenu`, `openContextMenu`, `closeMenu`, `MenuHost`, `PopUpButton`, `place`;
  `SegmentedControl`.
- `@burrow/ui` helpers: the motion hooks (`usePresence`, `useGlide`, `useHeightGlide`, `useListGlide`,
  `useFlash`, `motionMs`), `ranked` / `matching` / `rankMatch` / `fold`, `contrastRatio` / `hexToRgb` / `over`,
  `trackWindowFocus`, `installNativeMenuGuard`, `isDocumentVisible` / `useDocumentVisible`.
- `@burrow/ui` keys: `parseBinding`, `formatBinding`, `chordLabel` (modifiers in macOS order, `⇧⌘K`),
  `chordOfEvent`, `matchesBinding`, `keyVerdict` and its parts (`typingTakesKey`, `activatesControl`,
  `isTextInput`, `isRecordingTarget`).
- `@burrow/ui` page commands: `registerPageCommands`, `registerPageScope`, `setBindingOverrides`, `bindingOf`,
  `bindingHolders`, `pageCommandForKey`, `installPageKeys`, `runPageCommand`, `canRunPageCommand`,
  `setPageCommandErrorHandler`, `usePageCommands`, `useBindingLabel`.
- `@burrow/ui` theme: `applyAppearance`, `followAppearance`, `useAppearance`, `resolveScheme`, `applyLook`,
  `applyTextSize` (`data-scheme` and `data-accent` on `<html>`, the `restyling` guard).
- `@burrow/ui` palette: `Palette` with `PaletteRow`, `PaletteSection`, `PaletteTexts`: the command palette's
  shell with wrapping arrows and a Return that waits for loading results.
- `@burrow/ui/query` (a second entry point; `@tanstack/react-query` is an optional peer): `createQueryClient`,
  `invalidate`, `invalidateEvent`, `catchUpOnShow`, `ReadMeta`.
- `@burrow/ui` settings: `SettingsWindow` with `SettingsPage` and `SettingsRow`, `searchSettings`,
  `resolveSettingsTarget`, `settingsIndexProblems`, `Group`, `Row`, `Switch`, `SegmentedRow`, `DrillRow`,
  `TextField`, `NumberField`, `DraftField`, `ShortcutRecorder`, `ShortcutRow`, `reassignQuestion`, `StatusValue`.
- The token contract gained `--warning-text` (a warning's icon).
- Docs: `docs/ui.md` and `docs/crates.md` describe every export; ADRs 0009–0011.

### Migration

No app uses Burrow's code yet. The first adoption of an app follows `docs/adopting.md` and
`docs/roadmap.md` → What each app does when it adopts: rename the palette to the token contract, rename the
generic classes to BEM, mount the hosts, replace the app's copies with wrappers.
