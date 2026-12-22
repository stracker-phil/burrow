# Changelog

One entry per release, newest first. What an app notices without changing code is listed under **Behavior
changes**, a check each in the app's running build; every change an app must make to upgrade is listed under
**Migration**, as steps an agent can follow ([docs/releasing.md](docs/releasing.md)). Work since the last
release collects under **Unreleased**.

## Unreleased

### Behavior changes

None yet.

### Migration

None yet.

## 0.14.1 (2026-12-22)

- Plugin: `burrow:clean-up-code` takes a git ref as its scope (`git diff <ref>`); a release first runs it on
  the diff since the last tag.
- `burrow-tauri` `panel`: `Panel::make` makes a panel of a real window again. 0.14.0 refused every window that
  is key-value observed, and AppKit and WebKit observe each one from the moment it is built. The observers from
  before can still leave, where up to 0.13.0 one that left (the webview taken out of the panel) aborted the app.

### Behavior changes

- Panels are panels again, where 0.14.0 left them ordinary windows that activated the app and could switch
  Spaces. Check: open each panel over another app, also over a full-screen one; that app stays in front, and
  the log has no "stays a plain window" line.

### Migration

None.

## 0.14.0 (2026-12-22)

- `burrow-core`: `cli`, the launch front half every app wrote itself: `CliOutcome<M>` (`settle`,
  `start_or_exit`), `CliRequest<M>`, `ask`, `answer`, `print_result` and `print_error` (a closed pipe no longer
  panics), `AskError`, `LogLevel` (feature `clap` for `clap::ValueEnum`), `config_dir`, `fail`,
  `launch_failure` (from Taskboard, Launcher and Claude Manager).
- `burrow-core`: `error_json::{ErrorJson, FieldJson}`, the family's error shape (from five apps);
  `remote::IpcError<K>` and `QUIT_DELAY`; `bus::standard`, the standard command ids and `renamed(id)` for the
  older spellings.
- `burrow-core`: `undo::UndoStack<T>` (from Hamster and TimeTracker, with Launcher's case of a failed revert
  covered); `sqlite_file::{make_private, files, remove}` (from Hamster); `chosen_paths::ChosenPaths` (from
  TimeTracker and DataBee); `links::is_web_url(text)`, the check before a link goes to the browser (http and
  https, a host, no credentials; from the apps' copies).
- `burrow-core`: `dates` (feature `dates`): `DateLocale` writes dates and times through `NSDateFormatter` from
  an ICU template, in the Mac's locale, a named one or English in the Mac's region; `DateOrder` (from
  TimeTracker, Hamster, Claude Manager and Daybook).
- `burrow-core`: `panic_log::install_hook()` logs every panic with its message, place and thread;
  `panic_log::panic_message(payload)`; `restart_on_panic` logs the panic's message.
- `burrow-core` `process`: `stop_all()` stops every live run, for the app's quit beside `UsageLog::close`;
  `Run::run` waits for the exit without polling (a short program no longer costs 20 ms); `Duration::MAX` as a
  timeout or grace no longer panics; `path_with_tools()` returns an `OsString`.
- `burrow-core` `instance` and `ipc`: the IPC client refuses a line over `MAX_MESSAGE_BYTES` as
  `InvalidInput`; the server writes an answer within `read_timeout` and logs a refused connection and a
  failing accept once per run; the reserved request shape is documented on `Handler::Message`.
- `burrow-core`: `LaunchQueue::hold()`, for a page that stopped listening.
- `burrow-core`: `fs::is_temp_file(path)`, the temp names of `write_atomic`; `ClearOnDrop::try_begin(&flag)`
  sets a busy flag and returns its guard in one step, or `None` while the flag is set.
- `burrow-core` `json_store`: `JsonStore::reload()`; an update, `save` and a read-only store's `read` take in a
  change made outside the store's memory first; `coalescing(delay)` and `flush()` for UI-state stores;
  `try_update_async` and `save_async`; `Loaded::Newer` and the `"version"` convention; unknown top-level
  keys survive a save; a debug build panics on a store called from inside its own closure.
- `burrow-core`: `JsonStore::open_reported` and `KeybindingsStore::open_reported`, deprecated since 0.13.0, are
  gone.
- `burrow-core`: `KeyEdit` deserializes from the page's `ShortcutEdit`.
- `burrow-core` `watch`: `FolderWatch` reports `Changes::Rescan` when FSEvents dropped events, survives a
  panic in `on_change`, starts no batch after its drop, reports paths in the form of the given root, skips
  `write_atomic` temp files, and `start` keeps an error's kind (`NotFound` for a missing folder).
- `burrow-core`: `RotatingLog` serves several writers on one log name: the cap counts the file's bytes, a
  rotation runs once under a lock, and a writer whose file was rotated away or deleted follows at its next
  flush; a rotation removes files numbered past `keep`, left by a larger `keep` before.
- `burrow-core`: `sanitize_log_text` escapes tabs, control characters and Unicode's line separators and marks
  a cut with `…`.
- `burrow-core` `usage`: `MAX_EVENTS_PER_MINUTE`, a budget past which `UsageLog::record` drops events; dropping
  a `UsageLog` writes what is queued; a line torn by a crash no longer swallows the next one.
- `burrow-core` `no_network`: `NETWORK_CRATES` adds the TLS crates and more clients (`minreq`, `tonic`,
  `quinn`, `git2`, `ssh2`, `lettre`, the DNS resolvers); `resolved_network_crates` reads the tree with all
  features on; `dependency_names` names a renamed dependency by its package and reads a section header
  followed by a comment.
- `burrow-tauri`: logging in one plugin, `log::plugin(level)` or `log::plugin_with(builder, level)`, and
  `log::start(level)` before the builder, which keeps early records for the file; every panic is logged
  (`burrow_core::panic_log::install_hook`); a log file that fails to open is tried again after five seconds
  instead of staying silent; `log::page_error`, the body of the apps' `log_frontend_error`.
- `burrow-tauri`: `MenuBar::with_keys(source)` and `MenuBar::plan(menus, commands)`, the one way to plan a
  bar, with the owner's bindings and the resting keys; `MenuBar::wake_keys_on(event)`, a backstop that wakes
  resting keys when a window loses the focus or goes away; a menu update whose native call failed makes the
  next `show` build the menu again.
- `burrow-tauri`: `Plan::commands()` → `MenuCommand { menu, label, command, key, enabled, checked }`, the
  menus' commands for the palette with the key in the stored form (from Taskboard, Claude Manager, Launcher
  and TimeTracker, whose `MenuCommand`s carried the key in three notations).
- `burrow-tauri`: `hotkeys` (feature `global-shortcut`): system-wide keys from one list, `replace(app,
  hotkeys)`, refusing a bad, ⌘-less or doubled key before anything changes and returning the keys another app
  holds as `HotkeyError`s the app can show; `hotkey_accelerator(binding)`; none registered in a debug build
  (from Launcher, Daybook and TimeTracker).
- `burrow-tauri`: `screens` (feature `screens`): the screens, the pointer and the screen under it, and
  `top_center` for an overlay placed like Spotlight (from Daybook and TimeTracker).
- `burrow-tauri`: `window_frame`: a window's frame kept between launches (`FrameMemory`, `WindowFrame`,
  `frame_of`, `restore`, `fits`, `screens`), saved through the app's callback (from Launcher).
- `burrow-tauri`: `notifications` (feature `notifications`): `read`, `ask`, `Permission`, `settings_url`
  (from Daybook and Hamster).
- `burrow-tauri`: `usage::{record_command, record_from_page, set_enabled, folder, launch_how}` (from
  Launcher); `remote::quit_after_reply`.
- `burrow-tauri`: the small commands every app wrote: `launch::PageLaunches<T>` (the `LaunchQueue` with its
  delivery to the page and `launch_listen`'s body), `folders::{reveal, reveal_log_folder}`,
  `window::set_dock_icon`, `file_panel` (feature `dialog`: the file panels awaited).
- `burrow-tauri` `window`: `run_event(app, event, main)`, the run-loop arms every app has;
  `bring_to_front(window, dev_prefix)`; `MainWindow::send_page_command`; `panel::with(window, act)` runs code
  on a window's panel without the app's own `unsafe`.
- `burrow-tauri`: `Panel::make` works with tao 0.37.2 and later (Tauri 2.13), whose `TaoWindow` keeps its
  state in objc2's `ivars` variable: the panel class repeats whatever variables the window's class adds.
- `@burrow/ui`: `WindowRoot`, every window's crash screen, hosts and window wiring in one component (from
  Launcher).
- `@burrow/ui`: `createErrorReader(kinds, fallback)` builds an app's `toAppError` (`AppError`,
  `AppErrorField`, the shape of `burrow-core`'s error JSON); `createErrorReporting({ readError, log })`: the
  error toast that records the kind and logs `label (kind)`, never the message, with the request helpers and
  `reportUncaught` for `useWindowErrors`.
- `@burrow/ui`: `itemCommands(table)` declares each action on an item once and builds both the page commands
  on the current item and a right-click menu's rows on the clicked item, with their keys (from DataBee and
  Launcher).
- `@burrow/ui`: `registerPageScope` returns the function that removes the scope, like `registerPageCommands`;
  `recorded(command)`, the wrapper around `recordCommand` all seven apps wrote; the window's key handler reads
  each command's key from a cache the registry keeps, instead of parsing every binding on every keydown.
- `@burrow/ui`: one dismissal core for `Modal`, `Popover`, menus and `Palette`: the overlay on top when an
  event starts answers Escape or a press, and no other; `topOverlay()` and the overlay kind `"menu"`; one Tab
  trap that follows the newest sheet (`useTabTrap` leaves Tab to an open sheet).
- `@burrow/ui`: `confirm()` and `prompt()` say on the console when the window mounts no host; a question's
  `run` that takes over ten seconds can be left with Cancel or Escape; `ConfirmSheet.leaveWhileBusy`; the busy
  state survives a host that mounts again.
- `@burrow/ui`: `ErrorBoundary.resetKey` clears the crash screen when the shown page changes; the boundary
  shows a thrown `null`, `undefined` or string instead of giving up.
- `@burrow/ui`: `ShortcutEdit`, `ShortcutsPageTexts.checkFailed`, `ShortcutRecorder` `ref`.
- `@burrow/ui`: `setMenuKeys` also takes the `MenuShortcut[]` list as Rust sends it; `menuPaletteRows(commands)`
  builds the palette's rows from `burrow-tauri`'s `MenuCommand`s.
- `@burrow/ui`: Settings glue every app retyped: `useSettingsRoute` (the `?page=` route and the
  `open_settings` requests), `commandShortcutGroups` (Shortcuts rows from page commands, from Daybook),
  `settingsIndexRows` (the search rows of About and Launch at login), `statusDiagnostics` (a Status row's
  command as its button), `settingsWindowCommands({ close })` (the ⌘F and Escape commands of the Settings
  window); `SettingsTexts.resultCount(count)`, the hit count the Settings search reads out.
- `@burrow/ui`: `LaunchAtLoginRow` holds the asked state while an `onChange` promise is out and shows the state
  it resolves to (or the one before on `null` or a rejection); `checked` may be `undefined` while macOS is
  asked (from Daybook and TimeTracker).
- `@burrow/ui`: palette glue: `parsePrefix(text, prefixes)` (from Taskboard, Launcher, Claude Manager) and
  `settingsPaletteRows(pages)`, the Settings pages as palette rows.
- `@burrow/ui`: `rankIndex(items, text)`, a prepared index that folds the texts once for a list ranked on
  each keystroke; `ranked` and `matching` split the query once per call; `rankMatch` folds its query itself
  (a pre-folded query still works); scattered letters beyond the basic plane (emoji) match.
- `@burrow/ui`: `useFieldListKeys`, the highlight of a list driven from a text field (a panel view with
  `PanelInput` + `PanelList`): ↑↓ wrapping, PageUp/PageDown, Home/End, disabled rows skipped, ↩ once per press,
  the IME guard, a highlight the hook or the view holds, `allowNone` for an address bar. The palette runs on it.
- `@burrow/ui`: `Palette` indexes its rows once per `sections` and renders only the rows whose highlight
  changed on a key move (100 moves over 2,000 rows: about 8 s before, under 1 s now in jsdom); the check slot
  is drawn only in a list with options; two sections with the same caption no longer share a React key.
- `@burrow/ui`: `useListKeys` `primary`: with two lists in a window only the one holding the focus answers ↑↓,
  and the one marked primary when the focus is in neither; the listener is added once per mount.
- `@burrow/ui`: `useListGlide` `rows`: with it the list is measured only when the rows change (read just
  before the change reaches the page), not on every render of its host; `Toasts` passes it. The motion tokens
  are read only when a glide starts.
- `@burrow/ui`: `visit` with `maxBack: 0` keeps no place behind, where it kept them all.
- `@burrow/ui`: `SidebarRow` and `SidebarSection` (one selected marker, `aria-current="page"`; tokens
  `--sidebar-row-h`, `--sidebar-selected`, `--sidebar-selected-text`) and `SearchField`, on which
  `SettingsFilter` is built.
- `@burrow/ui`: `EmptyState`, `Disclosure` (a folding section, from Launcher's inspector),
  `HistoryButtons` (Back and Forward on two page commands) and `Skeleton` (a first load's breathing bars,
  from DataBee and Taskboard).
- `@burrow/ui`: `SheetForm`, `FormField` and `fieldErrors` (from TimeTracker and Hamster): a form sheet that
  keeps what was typed through a stray click and a refused save, a field whose error line keeps its height.
- `@burrow/ui`: `AccentSwatches` and `AccentDot` (from Daybook, TimeTracker and DataBee): the accent swatch row
  outside Settings, as a radio group, and the dot before a colored name. `AccentRow` draws its swatches with
  it.
- `@burrow/ui`: `useLook({ scheme, accent, textSize })` and `useSystemDark()` (from Daybook, TimeTracker,
  DataBee): a window's scheme, accent and text size in one call; Dark Mode for code outside CSS.
- `@burrow/ui`: `applyRememberedAppearance`, `rememberAppearance`, `rememberedAppearance`,
  `RememberedAppearance`: a new window paints the look the settings chose, not the defaults first;
  `useAppearance` remembers it.
- `@burrow/ui`: the palette token `--sidebar-bg`, which `Sidebar` and the Appearance tiles' sidebar paint
  (from Taskboard, DataBee, TimeTracker); the metric `--toasts-lift`, how much higher the toast stack sits
  over a status bar, which it glides along.
- `@burrow/ui`: `formatCount`, `formatBytes`, `plural` (from TimeTracker and DataBee); `classNames` exported;
  the utility classes `.spin`, `.spacer` and `.grow-text`.
- `@burrow/ui`: `useNow`, `useElementSize`, `useWindowSize`, `useListen` and `unlisten`, `onShown`,
  `undoToast(message, undo, label?)`.
- `@burrow/ui`: `createAutosave(options)` (`StandingAutosave`), the autosave of a store slice outside React
  (from the apps' view-state slices); `useAutosave` runs on it; `flushAutosaves()` saves every waiting draft of
  the window, for a close or quit handler.
- `@burrow/ui`: `useDraft` `same(draft, saved)` names a draft that means the saved value under another
  spelling; `RelativeTimeTexts.unknown` and `TimeFromNowTexts.unknown`, the text for a time that does not
  parse.
- `@burrow/ui`: icons are imported by subpath (`lucide-react/icons/<name>`), so a test file or the dev server
  no longer loads every lucide icon; `package.json` sets `sideEffects` to the stylesheets.
- `@burrow/ui/markdown`: `MarkdownEditor` takes `readOnly`; its handle runs `format(action)`, `undo()` and
  `redo()` (`MarkdownAction`).
- `@burrow/ui/testing`: `resetWindowState()` and `installDomStubs()` for an app's test setup; the style and
  boundary checks every app copied (`readSources`, `colorLiterals`, `colorLiteralProblems`,
  `customProperties`, `paletteProblems`, `scrollRuleProblemsIn`, `importSpecifiers`, `tauriImportOffenders`);
  the OKLCH contrast audit (`paletteColors`, `rgbToOklch`, `oklchToRgb`, `mixOklch`).
- `@burrow/ui/testing`: a pop-up button driver, `popUpValue`, `popUpOptions`, `choosePopUp`, `popUpButton`,
  `withMenus` (from Daybook, Hamster, TimeTracker); `@testing-library/react` and `user-event` are optional
  peers for it.
- Repository: `tests/fixtures/keys.json`, one table of bindings (stored form, label, accelerator, menu fit)
  read by the page's and both crates' tests; Burrow's UI tests render under StrictMode, as the apps do.
- Repository: checks that every module with window state is reset by `resetWindowState`, every palette token
  is read by a shared stylesheet, no shared hover rule changes layout (display, size, spacing, place), every
  export has a test naming it and every component and motion hook is drawn in the playground
  (`tests/surface.test.ts`), and `styles/index.css` imports every stylesheet under `ui/src`; the color-literal
  check knows every named color, `hwb`/`lab`/`lch`/`color()`, and scans inline styles.
- Playground: `check:playground` hovers every control and lists what moved on hover; the Markdown demo keeps
  a fixed height, so its Bold and Undo buttons stay put.

### Behavior changes

- A JSON file an editor saved with a byte order mark loads, where it was moved aside as `.corrupt` and the
  app started on defaults. Check: nothing.
- A settings file the owner linked into a dotfiles folder stays a link when the app saves it; the target gets
  the new content (atomically, 0600), where the link was replaced by a plain file. Check: link a settings
  file elsewhere, change a setting, `ls -l` the config folder.
- `JsonStore` no longer writes its value over a change made outside it: a hand edit, a restored backup or a
  second store's save is read in before the next update applies. Check: edit a setting in the file while the
  app runs, change another one in the app; the file holds both.
- `JsonStore::open`/`open_with`/`open_read_only`: a field that does not fit costs that field (the original
  is copied aside as `.dropped`), where the whole file was moved aside as `.corrupt` and defaults loaded;
  unknown top-level keys are written back. Check: add `"futureField": 1` to a settings file, change a
  setting; the key stays.
- An update that serializes to the bytes last written writes nothing (the comparison is against the last
  saved bytes, one serialization per update).
- Loading a writable `JsonFile` (every writable `JsonStore`) removes temp files a crashed save left, empty
  backups and all but the newest three `.corrupt` and three `.dropped` copies; `keep_copy` makes no copy when
  the newest one holds the same bytes. Check: the config folder holds at most three copies of each kind.
- `SaveError`'s text names the file by its name only: `Unreadable` and `ReadOnly` printed the full path, and
  an `Io` from a save now starts with the file's name (`settings.json: No space left on device`) where it
  named none. Check: an app that shows the error to the owner shows the file name.
- `KeybindingsStore::open_known` keeps the bindings of commands `knows` refuses in the file (it still ignores
  them when answering), where the next edit erased them. Check: switch off a plugin, change a shortcut, switch
  the plugin on again and relaunch; its shortcuts are back.
- Shifted punctuation with ⌘ or ⌃ is read from the physical key, as digits were, in the page and in Rust:
  ⇧⌘. is `Mod+Shift+.` (records, matches, goes on a menu item), and a binding written `Mod+Shift+>` or
  `Mod+Shift+{` reads as `Mod+Shift+.` or `Mod+Shift+[`. `ß` stays `ß` (was `SS` in the page), `F05` is
  `F5` and `CapsLock`/`Fn` name no key in both. Check: record ⇧⌘. in Settings → Shortcuts and press it.
- `lenient`, `lenient_or`, `lenient_list` log an ignored value by the field's type and the error's category,
  no longer by serde's message, which quoted the value. Check: put a word into a numeric settings field; the
  log line names the type only.
- Text logged through `sanitize_log_text` shows a tab as `\t`, an escape or NUL as `\u{1b}`/`\u{0}`, and a
  cut text ends in `…`. Check: nothing, unless a test of the app compares such a line.
- `RotatingLog` with `keep == 0` starts a new file after its log was deleted, where every flush failed and
  the process wrote into the deleted file until quit.
- `Remembered` runs its `set` and `remove` calls one at a time, so two concurrent writes of one account
  leave the value written last in memory, as in the Keychain.
- `FolderWatch` reports a path under the root as the app gave it (a linked folder, `/var/…`), where it
  reported FSEvents' real path. Check: a change in a watched folder still reaches the app.
- A program `Run` starts finds the family's CLIs in `~/.local/bin` by name (after Homebrew's folders, before
  the system's), and keeps an inherited `PATH` that is no UTF-8 where it was dropped. Check: a script the app
  runs that calls a sibling app's CLI by name.
- A process group a `Run` stops gets `SIGKILL` for members still alive 2 s after `SIGTERM`, also when the
  program itself ended at once; a background process a run left behind loses its stdout and stderr 500 ms
  after the run (its next write fails). Check: an app that starts a daemon through `Run` redirects its
  output (`> /dev/null 2>&1 &`).
- `forward_or_lock` retries a connection closed without an answer (an instance that is quitting) and waits
  for the lock within `Timeouts::startup`, instead of returning `LaunchError::Rejected` at once; it ends in
  `NoAnswer` when it keeps happening. `try_forward` reports a connection the instance reset as
  `Forward::Rejected`, where it was an `Err`. Check: quit the app and reopen it at once; the new launch opens
  a window.
- The usage log keeps at most 300 events a minute, and a command id its namer returns with three segments
  is recorded whole (`view:zoom:in`, where it was `view:zoom`). Check: nothing, unless the app's usage
  report groups by the cut ids.
- The no-network check finds more crates and looks behind features. Check: the app's no-network test is
  still green, or its allowed list names what it finds.
- `Panel::show` after `Panel::hide` makes the panel seen again, where it stayed an invisible key window: it
  sets the alpha back to 1 unless the app called `set_alpha` in between, so `set_alpha(0.0)` then `show` still
  fades in after paint. `Panel::make` returns false for a window under key-value observation. Check: open,
  close and reopen the panel; it shows its fresh page, and the log has no "stays a plain window" line.
- `autostart::set(app, true)` rewrites the LaunchAgent even when one exists, so one left with an old path or
  old arguments is repaired; `is_on` logs an agent it cannot read. Check: move the app, switch launch at login
  off and on, log out and in; the app starts.
- `SettingsWindow::open`/`prepare` with a page asked for while the window's page still loads shows that page
  once it has loaded; two first asks at once both get the window.
- `window::close_focused` (⌘W) closes the window in front through the app's `CloseRequested` handler. A window
  that handler does not keep (hide and `prevent_close`) is now closed, where ⌘W used to hide it. Check: ⌘W on
  every window of the app, then show it again.
- `MainWindow::show`/`show_in_background` unhide an app hidden with ⌘H. Check: ⌘H, then the Dock icon or a
  link shows the window.
- `registerPageCommands`: a second registration of an id covers the first while it is registered; removing it
  gives the id back to the first owner, where it removed the command for both. Check: open and close a second
  instance of a view that registers commands; the first instance's keys and menu items still work.
- `ShortcutsDialog` lists a page command whose key is its native menu item's accelerator (`setMenuKeys`), as
  its tooltip shows it. Check: open the `?` overview.
- `ShortcutsPage`: a rejected `refuse` shows `texts.checkFailed` on the row instead of an unhandled
  rejection, and a check that answers after a newer attempt on the same row is ignored. Reset and Remove in
  `ShortcutRow` leave the focus on the row's recorder, where it fell to the page. Check: press Remove with
  the keyboard, then Tab.
- `ShortcutRecorder` ignores key repeats: a held key that began before the recording records nothing.
- Settings fields (`TextField`, `NumberField`, `TimeField`, `DateField`, `DraftField`, `useDraft`): a field
  removed with a draft its checks accept commits it, as a blur would (a page change by keyboard, ⌘W); a step
  waiting for its pause commits too. A refused draft is dropped. Check: type in a Settings field, switch
  the page with a keyboard command, come back: the typed value is saved.
- `NumberField` treats `05` as the saved `5`: nothing is saved and `5` comes back. While a save is awaited,
  typing the old value back saves it, and Escape shows the draft under way.
- `timeAgo`, `shortWhen` and `timeFromNow` give "—" for a time that does not parse, where the first two
  threw in render and `timeFromNow` printed "NaN y ago". `timeAgo` and `shortWhen` add the year to a date of
  another year ("3 Nov 2023"); `timeFromNow` names a span that rounds up by the next unit ("1 h ago", not
  "60 min ago"). Check: a list with relative times shows them as before.
- `MarkdownEditor` and `toggleTask` treat a numbered item (`1. [ ] x`) as a todo: ⌘L ticks it instead of
  adding a second box, and a click on its box ticks it. Check: ⌘L twice on `1. Buy milk`.
- `MarkdownEditor` ignores a `value` that is one of its own earlier reports, so an app whose stored text lags
  keeps what was typed since; a value that differs from every report still replaces the text. Check: type
  quickly in the app's editor while it saves; nothing typed disappears.
- `MarkdownEditor`: a label or placeholder changed before `documentKey` changes stays on the new editor,
  where the first one came back; ⌘B or ⌘I pressed twice without a selection takes the empty markers off
  again. Check: ⌘B twice in an empty line leaves it empty.
- `useAutosave` saves a draft with the `save` it was made with, so a draft typed in one document never lands
  in the next; `reset` also drops a draft waiting behind a running save. A waiting draft is saved at once
  when the window hides, the page unloads or the component unmounts (not after its pause). Check: type in an
  autosaved field and close the window within the pause: the text is saved. An app's own unmount flush
  (Hamster, Daybook) can go.
- `useAutosave`/`createAutosave`: `isDirty()` is true until the save of the last change is through, where it
  turned false when the save started. Check: a close or quit handler that skips `flush()` when nothing is
  dirty; editing then quitting at once keeps the edit.
- `usePresentValue` takes a value made anew on every render, where it re-rendered without end; `usePaneSize`
  uses the fallback for a stored size that is not a finite number, where the pane lost its width.
- `useRecordedView` records one view once under StrictMode, where its doubled effect recorded it twice.
- `SettingsWindow`: a reveal or a picked search hit expires once its page is left, and a row that shows up
  after the row it sits `under` was revealed is washed without scrolling. Check: search a row that shows only
  behind a switch, pick it, go to another page and back, turn the switch on: the page does not jump.
- `StatusValue` keeps its icon slot for every tone: a plain value sits one icon width further left, and
  hover only fades the copy icon in, so a long value or a row's description no longer re-wraps. Check: hover a
  Status row with a long path.
- The Settings search announces its hit count and "No Results" in a status line (VoiceOver). Check: search
  with VoiceOver on.
- Reduced motion: the switch knob no longer glides and `rise-in` (menus, popovers, sheets, the palette) only
  fades; a flashed row (`data-flash`) and a found Settings row keep their wash for `--motion-highlight` and
  drop it at once instead of showing nothing. Check: turn on Reduce motion, toggle a switch, open a menu.
- `useAppearance` remembers the loaded scheme and accent in `localStorage` (`burrow.appearance`) and keeps the
  remembered look while its `scheme` is undefined, where it applied Automatic. Check: set Dark and an accent,
  open a second window: no light frame. Taskboard, Hamster and TimeTracker can swap `applyAppearance()` in
  their entry files for `applyRememberedAppearance()` with the same arguments.
- `Sidebar` paints its column with `--sidebar-bg`. Check: the main window's sidebar in both schemes.
- `AccentSwatches` shows a hue given twice once, and `AccentRow` with `withSystem` and a `"system"` in `hues`
  one System swatch, where both gave React a duplicate key and two checked radios.
- `Splitter`: a held arrow key resizes live and stores once when let go, where it stored on every repeat;
  Home and End go to the limits; a drag ends when the pointer capture is lost or a move arrives without a
  button, where the pane kept following the pointer. Check: hold → on a sidebar edge.
- `SegmentedControl` keeps a Tab stop while its chosen option (or, with none chosen, its first) is in
  `disabledOptions`: the first enabled option takes it. Check: Tab into a control whose stored option is
  disabled.
- `InlineText`: while an `onSave` promise is under way, leaving the field again with the same text sends
  nothing, and only the answer to the latest save closes or refuses. Check: rename a list twice quickly.
- `InlineText`: the button that shows the text is named "label: value" (the label alone while empty), so
  VoiceOver reads the value too, where it was named by the label alone. Check: the app's tests that find it
  by its label.
- `useAutoGrow` fits the field again when its lines rewrap: a new width or text size.
- `useHeightGlide` stops only its own glides when the state changes again, where it also cancelled a
  `data-flash` wash or a fade on the same child.
- `Toasts`: a toast's time stands still while the pointer is over the stack, the focus is inside it or its
  Details are open. Check: rest the pointer on an error toast for longer than 8 s; it stays.
- The toast stack glides when its bottom changes. Check: a toast, then whatever lifts the stack in the app.
- `TooltipHost`: the tooltip hides when the pointer leaves the window, its element is removed or the page
  scrolls by itself. Check: rest on a toolbar button, move up into the title bar; the tooltip goes.
- Overlays: a press on a sheet's scrim while a menu or popover is open closes only that; an Escape that closes
  an overlay no longer also runs a page command bound to Escape; focus returns to the first sheet's opener
  after a sheet that replaced it, and to the window's fallback when the opener is disabled; under StrictMode
  a sheet keeps the focus on its `autoFocus` button; Tab no longer leaves a sheet for the page under it, and
  a sheet portaled out of a `useTabTrap` panel keeps Tab. `Popover` keeps a child's `autoFocus`. Check:
  open a sheet with a pop-up button, open its menu, click beside the sheet; the sheet stays.
- `Popover` under a button opens above it where it does not fit below, and is placed again when the window
  is resized. Placed again for a new `at`, `boundary` or `anchor` (or by StrictMode's second effect run), it
  starts from the app's own placement, where it kept the side the last placement chose. Check: open a date
  popover from the last row of a list near the window's bottom.
- Menus: a submenu the pointer opened leaves the keys with its parent, and the arrow keys moving on from its
  row close it; a searching menu's field names the highlighted row (`aria-activedescendant`). Check: hover
  a row with a submenu, press ↑; the submenu closes.
- `MenuHost` registers its menu as overlay kind `"menu"`, no longer `"popover"`.
- `useListKeys`: a held ↩ runs `onEnter` once, not on every repeat; with the focus inside another
  `useListKeys` list, ↑↓ no longer move this one. Check: hold ↩ on a list row; one edit opens.
- `Palette`: PageUp/PageDown move the highlight by eight rows and Home/End to the first and last row; ↑↓
  with ⌘, ⌃ or ⌥ held are left to the field and the app (`onKeyDown`), where they moved the highlight.
  Check: open the palette, press End, then ⌘↑ in a field with text.

### Migration

- `burrow-core` `json_store`: `JsonStore::open_reported(path, repair)` becomes `JsonStore::open_with(path,
  repair)` and `store.loaded()`; `KeybindingsStore::open_reported(…)` becomes `open_known(…)` and `loaded()`
  (no app calls either today).
- `burrow-core` `json_file`: `Loaded` has a new variant `Newer`: a `match` on it without a wildcard adds an arm
  (tell the owner the file comes from a newer version and is not saved). To use the guard, give the stored
  type a top-level `version: u32` whose `Default` is the current version, raised when a change must not be
  opened by an older build.
- `burrow-core` `json_store`: a store whose `open_with` repair must also run on a file read again later
  (`reload`, an outside change) repeats it in its own code: the repair runs once, at open.
- `burrow-core` `json_store`, optional: an app that kept its own `spawn_blocking` wrapper around `try_update`
  or `save` may use `try_update_async` and `save_async`. A UI-state store (`ui_state.json`) opens with
  `.coalescing(Duration::from_millis(500))` and calls `flush()` on `RunEvent::Exit`.
- `burrow-core` `process`: `burrow_core::process::path_with_tools()` returns `OsString` instead of `String`:
  `Command::env("PATH", …)` takes it as it is; where the app needs text, call `.to_string_lossy()` on it.
- `burrow-core` `watch`: `FolderWatch::start`'s `on_change` takes `Changes` instead of `Vec<PathBuf>`: write
  `|changes| match changes { Changes::Paths(paths) => …what the closure did…, Changes::Rescan => …read every
  root again… }` (import `burrow_core::watch::Changes`). A closure that ignores its argument (`|_| …`) stays.
  An app that canonicalized the root before `start` only to match the reported paths may pass the root as
  it is.
- `burrow-tauri` `log`: `log::private_log_dir()`, `log::log_plugin()` and `log::init_logging(level)` are gone.
  Replace the three `.plugin(…)` lines with `.plugin(burrow_tauri::log::plugin(level))` (an app with its own
  `log_builder()…` passes it: `.plugin(burrow_tauri::log::plugin_with(builder, level))`; drop its `.build()`),
  and call `burrow_tauri::log::start(level)` as the first line of `run`, before anything logs.
  `after_logging` stays, after `plugin`. Check: `<app name>.log` gets the launch's first lines.
- `burrow-tauri` `menu`: `MenuBar::options()` is gone. Make the bar with its key source,
  `MenuBar::new().with_keys(move || <the keybindings store's map>)` (a bar the owner cannot rebind, a tray,
  stays `MenuBar::new()`), and replace `plan(…, &overrides)` / `plan_with(…, bar.options())` in production
  with `bar.plan(&menus, &commands)`. Taskboard, Daybook, TimeTracker's tray and DataBee planned with
  `&KeyOverrides::new()`: check whether their owner's bindings belong on the menu (they do for the app's
  bar). Add `if bar.wake_keys_on(event) { refresh(app) }` to the window-event handler. The free `plan` and
  `plan_with` stay for tests. Check: rebind a menu command in Settings → Shortcuts; the menu shows the new
  key.
- `@burrow/ui` `ShortcutsPage`: `onChange(item, binding, takenFrom)` becomes `onChange(edit, item)` with one
  `ShortcutEdit` (`set` with `binding` and `takenFrom`, `clear`, `reset` with `takenFrom`). Keys are saved one
  edit per action and conflicts are resolved in Rust:
  1. Give the app one Tauri command that takes `edit: burrow_core::keybindings::KeyEdit` (it deserializes the
     page's `ShortcutEdit`) and calls `KeybindingsStore::apply(&edit, &defaults)` (or `apply_async`), then
     sends the new overrides as before.
  2. On the page, pass `onChange={(edit) => api.keybindingEdit(edit)}`.
  3. Whole-map apps (Taskboard, Daybook, TimeTracker, DataBee): drop the page's `withBinding` call and the
     `KeyEdit::replace` command. Per-action apps (Hamster, Claude Manager, Launcher): drop the `save` helper
     that chose between set, reset and reassign; Hamster keeps its own checks in its command before `apply`.
- `@burrow/ui` `runPageCommand`: `fromMenuBar` is for CLI requests, links and notifications only: Taskboard
  and DataBee drop it from their `page_command` listener (`runPageCommand(id)` there). A native menu click
  then runs a command under an open sheet only when it is `aboveOverlays`, as the menu's enabled state
  already says.
- `@burrow/ui` styles: the window and motion states are attributes now (ADR 0010), no bare classes:
  - CSS: `:root.window-blurred` → `:root[data-window-blurred]` (Daybook `settings.css`, `shell.css`; DataBee
    `theme.css`); `.restyling` → `[data-restyling]`; `.motion-off` → `[data-motion-off]`; Burrow's `.flash`
    → `[data-flash]`.
  - Code that set the class: `classList.add("flash")` → `setAttribute("data-flash", "")` and
    `classList.remove("flash")` → `removeAttribute("data-flash")` (Hamster `AccountPage.tsx`, Claude Manager
    `issues/reveal.ts`); a `flash` in a `className` list from `useFlash` → `data-flash={flashing || undefined}`
    (Taskboard `BoardCard`, `TableRow`, `IssueRow`). DataBee's own `.flash` and `.motion-off` rules are its
    own and need no change.
  - Tests that read `classList.contains("window-blurred")` or `"restyling"` read `hasAttribute("data-…")`.
- `@burrow/ui` sheets: `Modal`, `ConfirmSheet`, `PromptSheet`, `confirm()` and `prompt()`: `dismissOnScrim`
  defaults to false; a sheet closes by a button or Escape. A sheet that should close on a press beside it
  passes `dismissOnScrim` (or `dismissOnScrim: true` in the question). Drop wrappers and props that only set
  `dismissOnScrim={false}` (Hamster's and Claude Manager's `Modal` wrappers, TimeTracker's six sheets).
- `@burrow/ui` overlays: an app that told menus from popovers by `isMenuOpen()` beside `openOverlays()` reads
  `topOverlay()?.kind` (`"menu"`) instead (Launcher's `heldBack`; TimeTracker's `editorTakesKeys` is
  `topOverlay()`). A check for `kind === "popover"` that meant a menu too adds `"menu"`.
- `@burrow/ui` accent classes: an app stylesheet that styles `.settings-accent` or `.settings-accent__swatch`
  styles `.accent-swatches` and `.accent-swatches__swatch` instead; an app's own `.accent-dot` and
  `.accent-swatches` rules give way to `AccentDot` and `AccentSwatches`.
- `@burrow/ui` `SettingsFilter`: an app stylesheet that styles `.settings-filter__input` styles
  `.search-field__input` instead (`SettingsFilter` is a `SearchField`; its root keeps the `settings-filter`
  class).
- `@burrow/ui` tokens: every palette defines `--sidebar-bg` in every scheme (the main window's sidebar
  surface; `--window-bg` for an app whose sidebar was untinted); the app's `paletteProblems` test lists it
  until then. An app rule that paints `.sidebar` or its own sidebar column with `var(--sidebar-bg)` can go.
- `@burrow/ui` toasts: an app that moved the toast stack over a status bar (`.toasts { bottom: … }`, or
  `--toasts-inset` set on `.toasts`) sets `--toasts-lift` on `:root` to the bar's height instead (Taskboard,
  DataBee, TimeTracker), and drops its own `transition: bottom`.
- `@burrow/ui` `InlineText`: app tests that find an `InlineText` by `getByRole("button", { name: "<label>" })`
  find it by `{ name: "<label>: <value>" }` or `{ name: /^<label>/ }`; the field while editing keeps the label
  as its name.
- `@burrow/ui` peers: raise `lucide-react` to 1.63 or later (`bun add lucide-react@latest`): the package
  imports icons by subpath, which older versions do not export. DataBee (1.57), Daybook and TimeTracker
  (1.61) need it.
- `@burrow/ui/testing`, optional: in the test setup, replace the list of resets (`closeMenu`, `resetToasts`,
  `resetConfirm`, `resetPrompt`, `resetOverlays`, `resetPageCommands`, `resetFocusFallback`) with
  `resetWindowState()` and the DOM stubs with `installDomStubs()`. A reset added later reaches only apps that
  call `resetWindowState()`.

## 0.13.0 (2026-12-16)

- `burrow-core`: `VERSION`; `CommandBus::registered_id(id)`; `UsageLog::name_commands_by(f)`;
  `JsonStore::loaded()` and `KeybindingsStore::loaded()`: how the file loaded, whichever opener opened it
  (from Launcher's request for a reported `open_keeping_dropped`).
- `burrow-tauri`: `menu::about_metadata()`; `Item::action(label, id)` and `Item::enabled(on)` for a tray's own
  rows (from TimeTracker); `MenuSpec::flat(entries)` puts its entries at the top level, for a flat tray menu
  (from Daybook).
- `@burrow/ui`: `PanelList.highlight`, `PanelOption.keys`/`narrowKeys`/`leadTone` (from Daybook);
  `DraftField` takes `type="number"` with `min`/`max`, `texts` and `bare` (from Daybook); `MenuItem.disabled`,
  `AccentRow`/`TextSizeRow` `labels`, `Confirmation.id` and the `DebounceOptions` type, so props read alike
  across components.
- Repository: checks that every export is described in `docs/ui.md`, every docs link resolves and
  `Cargo.lock` and the changelog carry the version; `release.sh` closes an empty section as "None.".

### Behavior changes

- The About panel reads `Version <app version> (Burrow <version>)`. Check: open About in the app.
- `usage_id` drops a second segment that holds a path: `switch:/demo/site` is recorded as `switch`.
- `Item::key_of(lender)` carries the item's own `key` while the lender has no default key on the menu (a page
  command, or an item without one), where it had none. Check: the item shows its key in the menu. A
  `key_of` item that takes no key (`no_key`, `action`) no longer borrows one.
- Fixes from the library audit:
  - `Running::finish` reads stdout the caller left while the program ends, up to `max_output`: a program
    that printed more than the pipe holds is no longer stopped as hung.
  - `fs::write_new` leaves no half-written file behind when a write fails, so a retry succeeds.
  - The usage log files a line under the month it was recorded in, and prunes old files when a month
    begins, not only at launch.
  - `RotatingLog` refuses a link planted under the log's name (`O_NOFOLLOW`).
  - `Remembered` no longer keeps a value read while a `set` or `remove` of it was under way.
  - `restart_on_panic`, dropped or aborted, stops its current run too.
  - `user_tool_folders` lists `/opt/homebrew/bin` before `/usr/local/bin`, the order of
    `path_with_tools`, so both find the same copy of a tool.
  - `burrow-tauri` menus: two items of one command no longer overwrite each other's state (the bar is built
    again instead); `check_key` refuses a key only when no item of the command takes one, as
    `shortcuts` lists it; a checkbox click reads the shown checkmark on the main thread.
  - `useDraft` fields (`DraftField`, `TextField`, `NumberField`, `TimeField`, `DateField`) and `InlineText`:
    an `onCommit`/`onSave` promise that rejects keeps the draft for another try, with no unhandled
    rejection.
  - `TooltipHost`: an element whose `title` prop is removed loses its tooltip and the name it gave.
  - `confirm`: a question asked while another's `run` is under way waits until that one is answered,
    rather than telling its caller "cancelled" after the action ran.
  - `SwitchInput readOnly` stays enabled and focusable (`aria-readonly`); a click doesn't change it.
    Check: a read-only switch in Settings is reached by Tab.
- `PanelFooter` keeps its status region mounted while empty, so the first status is announced too; an error
  is announced at once in the same region. A `Popover` whose first control is a link focuses the link.
- A Status row with a long detail keeps its value: the label takes at least half the row and wraps, the
  value is cut past that. Check: Settings → Status with a long description.

### Migration

- `menu::Item` and `menu::PlannedItem` are `#[non_exhaustive]`: a struct literal of either (in an app's tests)
  becomes `Item::new(…)` with its builders, or a planned item taken from `plan(…).item(command)`, compared
  field by field. Reading their fields is unchanged.
- `PlannedItem.takes_key` is `owns_key`: rename the reads (Settings → Shortcuts code, palette filters).
- `menu::{Update, ItemChange, SubmenuChange}` and `Plan::update_from` are internal to `MenuBar`: an app that
  imported them drops the import; `MenuBar::show` does the update.
- Plan with `bar.options()` in place of `PlanOptions { keys_paused: bar.keys_paused() }` (the literal still
  compiles).
- `JsonStore::open_reported` and `KeybindingsStore::open_reported` are deprecated, a warning under clippy's
  `-D warnings`: open with `open_with` / `open_known` and read `store.loaded()`.
- `SegmentedControl` is a `radiogroup` of `radio` buttons with `aria-checked`: an app's test that finds its
  options by role `button` and `pressed` asks for role `radio` and `checked`; app CSS that styled
  `.segmented__btn[aria-pressed="true"]` (Daybook's `settings.css` and `shell.css`) reads `[aria-checked="true"]`. Check: Tab reaches the chosen
  segment once, the arrow keys switch.
- `pending::NoReply::Dropped` is gone (it could not happen): drop its match arm.
- `keybindings::KeyOverrides` is gone as a second path: import `keys::KeyOverrides`. `keys::Chord` has no
  `Default`; build one with `Chord::parse`.
- Deprecated, still working: `MenuItem.enabled: false` (use `disabled: true`), `AccentRow`/`TextSizeRow`
  `names` (use `labels`) and the `label` of `AppearanceRow`/`AccentRow`/`TextSizeRow` (use `texts.mode`,
  `texts.accent`, `texts.textSize`).
- The classes `toast--gone` and `panel__status--error` are gone: app CSS reads `.toast[aria-hidden="true"]`
  and `.panel__status[data-tone="error"]` (no app styles them today).
- An app that named its usage log's commands itself (Daybook's `command_id`, Claude Manager's own cut) calls
  `burrow_tauri::usage::name_commands_by(app, |id| bus.registered_id(id).map(Into::into))` once the bus is
  managed and drops its own naming.

## 0.12.0 (2026-12-15)

- The usage log (catalog `usage-log`), from Taskboard: `burrow_core::usage` (`UsageLog`, `UsageEvent`; every
  text field cleaned to ids on the way in, files 0600 written by a thread, a year kept), `burrow_tauri::usage`
  (`manage`, `record`, `close`; no-ops while no log is managed) and the page's recorder in `@burrow/ui`
  (`setUsageRecorder`, `recordUsage`, `recordCommand`, `runVia`, `useRecordedView`, `useRecordedOverlays`).
- `burrow-core`: `KeybindingsStore::open_reported`, which says when a broken `keybindings.json` was moved aside.
- `@burrow/ui`: `copyWithToast(text, done, failed?)`, from Taskboard and Daybook.

### Behavior changes

None.

### Migration

None.

## 0.11.0 (2026-12-15)

- `burrow-core`: `paths::tilde_in`, every home path in a text shown from `~` (from Launcher);
  `CliLink::NotApplicable` for a debug build and `CliLink::of_build(link, binary, debug)`; `fs::write_new`
  (from Daybook and Claude Manager) and `lock::ClearOnDrop` (from Daybook).
- `@burrow/ui`: `askedConfirmation()`, `askedPrompt()` and `shownMenu()`, the open question or menu for an
  app's debug hooks; the panel view parts from Daybook (`PanelInput`, `PanelPrompt`, `PanelList`,
  `PanelOption`, `PanelCaption`, `PanelFooter`, `useTabTrap`), drawn as the palette; `SegmentedControl`
  takes `keepFocus`.

### Behavior changes

- `useListGlide`: a list that re-renders mid-glide no longer kicks rows back; a row that stays finishes its
  glide, one that moves again glides on from where it shows. Check: reorder a list twice in quick succession.

### Migration

- `burrow-core`: a `match` on `status::CliLink` adds the `NotApplicable` arm (`StatusTone::Info` by
  `.tone()`); an app that built its debug row by hand can use `CliLink::of_build`.

## 0.10.0 (2026-12-15)

- `burrow-tauri`: `panel` (feature `panel`), a window as a non-activating `NSPanel` from Launcher, Daybook and
  TimeTracker; `dev::webkit` (feature `webkit`, debug builds), a window's `snapshot` from Claude Manager,
  `eval_value` that returns a script's value, and `keep_painting`.
- Plugin: the `clean-up-code` skill moved in as `burrow:clean-up-code`; the blueprint's templates no longer
  carry a copy, and their `ship-step` and `commits.md` call the plugin's.
- `@burrow/ui/markdown`: `MarkdownEditor`, the CodeMirror 6 Markdown editor from Daybook and Hamster, with keys
  the app sets, a link toggle, mentions and a CSP nonce; its CodeMirror packages are optional peer dependencies.
- `useDebounced` takes `{ maxWaitMs }`; `shownBindingOf` (and the tooltips) fall back to the menu key of a page
  command's `page:<id>` item; `AccentRow` is generic over the app's accent type; `SettingsPage.attributes` go
  on the page's nav item; `DraftField` takes `className`.
- `burrow-core`: `lock::CondvarExt` (`wait_unpoisoned`, `wait_while_unpoisoned`); `JsonFile::load_reported` says
  whether a broken file was moved aside (`Loaded`); `StatusRow::anchored(id)`. `@burrow/ui` exports the
  `StatusGroup` and `StatusRow` types.
- `timeFromNow`: a span before or ahead of now without dates ("in 3 h", "2 mo ago").
- `textSizeCommands`: ⌘=, ⌘- and ⌘0 over the text size steps.
- `menu`: `Plan::check_key` refuses a key macOS's own item in the table holds (⌘H, ⌘M, ⌃⌘F …) with
  `KeyRefusal::Reserved`, also while the keys rest; `Native::key()` and `Native::name()`.
- `acceptsGlobal`, `SYSTEM_SHORTCUTS` and `findTakenShortcut` for a system-wide shortcut's row.
- `confirm({ run })` keeps the sheet open while its action runs and shows a failure in place; `confirm` and
  `prompt` take `cancelAttributes` and `actionAttributes`.
- From DataBee's feedback: `PopUpButton plain`; a menu row's `keys` (announced as `aria-keyshortcuts`, outside its
  name) and `ariaKeyShortcuts`; `LogFolderRow description`; `DiagnosticsGroups` group `empty` and `action`;
  `ShortcutGroup.anchor`; `Sidebar` `strip` and `scroll`; `useBinding(id)`; `revealIn(scroller, element)`;
  `Palette` `overlay` and `listRef`.
- `JsonStore::open_reported`, `LaunchQueue::take_held` (a page that asks for held messages instead of
  listening) and `secrets::serialize_exposed_option`.
- `process`: `Output.combined` (both pipes in arrival order), `Run::stdin(bytes)`, `RunError::TimedOut.output`
  (what a stopped program printed) and `Run::start` → `Running`, a program that streams until it is stopped.
- `Modal`, `ConfirmSheet`, `PromptSheet` and `Popover` take `leaving` (fading out, from `usePresence`), and
  `usePresentValue(value)` keeps the last value while it fades out.
- `withBinding(custom, id, binding, from?)`: a Shortcuts page's edit as one change, dropping an override equal to
  the default (TimeTracker's `bind`/`reassign`, Taskboard's `withBinding`).
- `burrow-core` `watch` (feature `watch`): `FolderWatch` reports changed files in batches (Daybook's vault watcher,
  Claude Manager's environment watcher), and `batches` is the batching alone.
- `burrow-tauri` `window`: `MainWindow` (show, show in the background with `window_opened`, hide, run a page
  command) and the window in front (`focused_label`, `close_focused`), as Taskboard, Claude Manager, Launcher and
  TimeTracker each wrote them.
- `burrow-tauri` menus: `Item::key_of(lender)` (DataBee's `fallback_for`, TimeTracker's `BORROWED_KEYS`), and
  `MenuBar::tray(id)` behind the feature `tray`, which keeps a tray icon's menu like the bar.

### Behavior changes

- `Plan::update_from` changes an item's label in place (`ItemChange::text`) instead of rebuilding the bar.
- `ConfirmHost`, `PromptHost` and `MenuHost` fade an answered question or a closed menu out instead of dropping it;
  it takes no keys or presses meanwhile and the focus is back at once. Check: a test that waits for a sheet to go
  runs without the stylesheet (no motion), as before.
- `DiagnosticsGroups` leaves out a group without rows unless it has `empty` or `action` (it drew an empty card).
  Check: a Status group that can be empty shows its `empty` text or goes.
- `hexToRgb` reads `#rgb` and throws on text that is no hex color (it returned `NaN`s).
- `Popover` with `at` places itself again when its size changes, so content that loads later can't push it past
  the window. Check: a popover near the bottom whose content arrives after it opens.
- `Splitter`: while one is dragged, the resize cursor holds over every pane and text can't be selected.
- A menu row's `hint` is a word of its own in the row's name ("Delete Forever", not "DeleteForever").
- `Popover` with `at`: where it does not fit below the point, it opens above its `anchor` (or the point)
  instead of sliding up over the button. Check: open a popover from a button near the window's bottom.
- `Palette`: hovering a row that is partly out of view no longer scrolls the list; keys and new rows still do.
  Check: hover the last, half-visible row; the list stays put.
- A disabled control in a disabled Settings row dims once, not twice. Check: a disabled pop-up in such a row.
- `useFlash` lasts the app's `--motion-highlight`, so the highlight no longer ends before its fade. Check: an
  app with a longer `--motion-highlight` flashes a row to its end.
- `--font-ui` no longer names Inter (it never applied on macOS).

### Migration

- `burrow-tauri` `ItemChange` has a `text` field and `Item` a `key_of` field: a struct literal of either adds
  `..Default::default()` (`ItemChange`) or builds the item with `Item::new` (`Item`).
- The `ts` feature (`burrow-core`, `burrow-tauri`): `StatusGroup`, `StatusRow`, `StatusTone` and `MenuShortcut`
  no longer derive `ts_rs::TS`; they name their `@burrow/ui` declarations (`import("@burrow/ui").StatusGroup`)
  and export no file. After upgrading, regenerate the app's types, delete the stray `StatusGroup.ts`,
  `StatusRow.ts`, `StatusTone.ts` and `MenuShortcut.ts` at the export root, and drop workarounds that named
  `@burrow/ui`'s types by `#[ts(type = …)]` (Launcher) or kept the feature off (Claude Manager). A page that
  read `StatusRow` from the generated file now gets `@burrow/ui`'s `StatusRow`, the same shape plus `anchor`.
- `menu`: `Plan` has a new field `reserved` and `KeyRefusal` a new variant `Reserved(Native)`: a `Plan { menus }`
  literal adds `reserved: Vec::new()`; an exhaustive `match` on `KeyRefusal` adds the arm (its `Display` reads
  "macOS keeps this key for Hide.").
- `process::Output` has a new field `combined`, and `RunError::TimedOut` a new field `output`: an app that
  builds an `Output` (a fake runner) adds `combined`; a `TimedOut { program, timeout }` pattern adds `..`.

## 0.9.2 (2026-12-15)

- Plugin: new skill `burrow:change-requests` works through the owner's list of changes and bug reports in an
  app session (asks once, plans the items as steps, builds and commits them, reports per item).
- Catalog: new `app-identity` (a signature hue per app, `--app-hue`, tints the sidebar and the Settings page
  list; `apps.md` → Signature hues) and new `usage-log` (interaction events without content in monthly
  JSONL). Apps take both through `align` or `upgrade`.

### Behavior changes

- `Toasts`: a toast's shadow no longer falls on the toast below it; every shadow lies under the whole stack.
  Check: show three toasts at once; the lower ones look as clean as the top one.

### Migration

None.

## 0.9.1 (2026-12-10)

### Behavior changes

- `TooltipHost`: the `aria-label` it gives an icon-only control from its `title` follows a new title (after a
  language switch). Check: switch the language, hover an icon button; VoiceOver reads the new name.

### Migration

None.

## 0.9.0 (2026-12-10)

- `burrow-core`: `task::restart_on_panic` runs a background loop again after a panic; `burrow-tauri`:
  `task::supervise` spawns it on Tauri's runtime.
- `bun run check:playground` clicks every playground control twice in headless Chrome and lists what moved.

### Behavior changes

- `InlineText`: the field keeps the size of the text it replaces, so nothing beside or under it moves when
  editing starts. Check: click a title next to a button; the button stays put.

### Migration

None.

## 0.8.0 (2026-12-06)

- `burrow-core`: `CommandBus::infos()` without a host; `Secret` deserializes from a string and
  `secrets::serialize_exposed` writes it where a field must carry it.
- `burrow-tauri`: `log::log_builder_routing` gives one log target a file of its own;
  `autostart::plugin_with_debug_agent` lets a debug build use its own LaunchAgent; `SettingsWindow::prepare`
  builds or routes the window without showing it.
- `@burrow/ui`: `attributes` (`data-*`, the `DataAttributes` type) on `Modal`, `Popover`, `Sidebar`, `Splitter`,
  `ShortcutsDialog`, `Palette`, `PopUpButton` and its options, `SegmentedControl` and its options
  (`optionAttributes`), `MenuItem`, `confirm()` and `prompt()`; `data-page` on the Settings nav buttons;
  `Modal` `variant` (`panel`, `bare`); `SegmentedControl` `labels` may be nodes; `TooltipHost` leaves cut-off
  text marked `data-reveals` alone; `useAutosave` (with `maxWaitMs`) and `useApiResult`.

### Behavior changes

None.

### Migration

None.

## 0.7.0 (2026-12-04)

- `@burrow/ui`: every size in the shared stylesheets is a multiple of the `--px` token, so an app whose chrome
  scales with its text size sets `--px` once; `--palette-highlight-text` and `--palette-highlight-muted`;
  `InlineAlert`; `menuCanCarry`; `setTimeLocale`; `InlineText`'s `onSave` may refuse; `confirm()` and
  `ConfirmSheet` take `cancel`, `defaultButton` and `items`; `Popover` takes `at` and needs no `anchor`;
  `ShortcutsPage`'s `refuse` may return a promise; `menuShortcutGroups`'s `oneGroup`;
  `DiagnosticRow.description`; `PopUpOption.title`; `Palette`'s `runsModifiedReturn`. `@burrow/ui/query`:
  `refreshed`, payload-keyed `Invalidations` and `invalidateEvent(…, payload)`.
- `burrow-core`: `Run::env` and `Run::env_remove` take any `OsStr`; `StatusRow::describing`; the feature
  `ts` derives `ts_rs::TS` (ts-rs 12) on `StatusGroup`, `StatusRow`, `StatusTone`.
- `burrow-tauri`: `log::after_logging`; the feature `ts` for `MenuShortcut`.
- The catalog and templates: the align audit is step 1 of every adoption and upgrade, the plan runs in phases,
  a hand-check list, hover never moves anything, state that logs opens in `after_logging`; the menu and
  Settings token names in `ux.md` match the stylesheets.
- TimeTracker can drop its 43 rem metric overrides (set `--px`), its `.popover.scroller` and palette
  highlight overrides, `refreshed()`, its `TEXT_SIZES` copy, the scroll workaround around `useListGlide`, its
  `menuCanCarry`, its `StatusReportGroup` type, `.view-alert` and `LAST_USED`'s locale; Claude Manager its
  `MenuShortcut` mirror, the lossy env conversion, its grouping of menu shortcuts and its `state_plugin`.

### Behavior changes

- `useListGlide` on a list that is itself the scroller no longer glides every row after a scroll: scroll a
  long list, hover a row, and nothing moves.
- A `.popover` that is also a `.scroller` scrolls; any other clips with `overflow: clip` instead of
  `hidden`: check a popover with a long list.
- The palette's highlighted row colors its title and its details through the new tokens; with the defaults it
  looks as before.

### Migration

- An app that builds `StatusRow` with a struct literal adds `description: None` (or uses `StatusRow::new`).
- An app that sets metric tokens in rem to scale its chrome removes those overrides and sets
  `--px: calc(1rem / 14)` on `:root` instead; overrides of single tokens for its own look stay.

## 0.6.0 (2026-12-03)

- `@burrow/ui`: `SegmentedControl` `disabledOptions`; `PopUpOption.disabled`, `PopUpButton` `icon` and
  `caption`; `SwitchInput` `readOnly`; `DiagnosticRow.anchor`; `NumberField` without `min`/`max`;
  `setMenuKeys` for keys of native-menu commands in `withKey`, `useBindingLabel` and `data-command`
  tooltips; `menuShortcutGroups` and the `MenuShortcut` type; `onError`'s `stage` in `useLaunchEvents`;
  `succeeded` in `createRequestHelpers`.
- `burrow-core`: `NETWORK_CRATES` adds the server crates `tiny_http`, `axum`, `actix-web`, `warp`;
  `declared_network_dependencies_with`, `resolved_network_crates_with`, `dependency_names`;
  `ipc::is_unusable_reply`; `Run::env_remove`, `Run::env_clear`, `Run::args` takes any `OsStr`;
  `KeyDefaults::with`, `KeybindingsStore::in_memory`; `SaveError::kind`.
- `burrow-tauri`: `MenuShortcut` serializes (camelCase); `dev::var` is public.
- Claude Manager can drop its own segmented control, `TokensField`, `withKey`, `EXTRA_NETWORK_CRATES`, its
  `MenuShortcut` mirror and its `.switch:disabled` override, and move its pop-up fields and toolbar buttons
  to `PopUpButton`.

### Behavior changes

- Burrow's log lines name a file by its name, never its folder, and an io or JSON error by its kind and
  position: check that a moved-aside or repaired file still logs a warning.
- `CliLink::of` reads a relative link target from the link's folder: a link installed with a relative
  target now shows as installed.
- A palette section keeps its rows when a section arrives above it: no row under the pointer is replaced
  while data loads.
- The no-network check fails on a server crate (`tiny_http`, `axum`, `actix-web`, `warp`) it passed before.

### Migration

- `NETWORK_CRATES` is now `[&str; 15]`: code that names the array's type changes the length or uses a slice.
- `FieldTexts` has a new `whole` message: an app that builds a complete `FieldTexts` object (not a
  `Partial`) adds it.
- `LaunchEventsOptions.onError` receives a second argument; a handler typed with one parameter still fits.

## 0.5.0 (2026-12-02)

- `@burrow/ui`: `useAutoGrow` (a text area that fits its text, from Taskboard); `useListKeys` and the
  back/forward functions `visit`, `stepBack`, `stepForward` (from Claude Manager).
- `@burrow/ui/testing`: a door for an app's tests with `mockApi` (the app's `api` as Vitest mocks) and
  `createEventHub` (Rust's events, fired inside `act`), replacing each app's hand-written event plumbing.
- `burrow-core`: new modules `secrets` (`Secret`, `SecretStore`, `Keychain`, `Remembered`, `MemorySecrets`,
  from Daybook, Taskboard and DataBee), `process` (`Run` with timeout, capped output and process-group stop,
  from Daybook and Launcher) and `status` (Status page rows and `CliLink`, from Taskboard).

### Behavior changes

None.

### Migration

None.

## 0.4.0 (2026-12-02)

- `@burrow/ui`: every shared stylesheet puts its rules in the `burrow` cascade layer, so the app's own rules
  win without specificity fights and `styles.css` can be imported whole.
- `@burrow/ui`: `PageCommand.exclusiveWith` names commands that never apply at once, so `bindingHolders`
  lets them share a key (two Escapes in nested views).
- `@burrow/ui`: `InlineText` (text edited in place, from Launcher and Taskboard), `timeAgo` and `shortWhen`
  (relative times), `createRequestHelpers` (`fail`, `attempt`, `refusalOf`), `useLaunchEvents` (launch events
  held until the page listens, from Taskboard).
- `burrow-core`: new module `error`: every Burrow error is `Classified`, and `from_burrow_errors!` writes an
  app's `From` impls through one mapping function.

### Behavior changes

- Any unlayered rule of the app now beats Burrow's rules, also a less specific one: an app's element rules
  (`button`, `input`, `a`) restyle Burrow's controls, and an override that used to lose to a longer Burrow
  selector now applies.

### Migration

- Look for the app's element and global rules that target what Burrow styles (`button`, `input`, `select`,
  `a`, `[role=…]`); move resets into a layer declared before Burrow's (`@layer reset, burrow;`, ui.md →
  Styles) or scope them to the app's own classes. Check each screen in the debug app in both schemes.
- An app that imported single stylesheets to dodge class collisions may import `@burrow/ui/styles.css`
  whole; drop overrides that only existed to beat Burrow's specificity.

## 0.3.2 (2026-12-02)

- `@burrow/ui`: `runPageCommand` takes `fromMenuBar` for runs from the native menu bar and notifications,
  which an open overlay no longer holds back; every page command run closes an open `@burrow/ui` menu.
- `@burrow/ui`: `invalidate` matches keys of plain values by hash, one pass over the cache.
- `@burrow/ui`: `ReadMeta` is a type, so a misspelt `meta` key fails to compile.
- `@burrow/ui`: `useOpenSettings()` for an app's own drill-down rows; `useDraft` exported for an app's own
  fields; a picked Settings search hit keeps its wash when the app clears `reveal`.
- `@burrow/ui`: `DateField`, beside `TimeField`.
- `@burrow/ui`: `Palette` takes `aside` (a line in the field's row) and `onHighlight(row)`.
- `burrow-core`: `JsonStore::save()` writes an unchanged value; `KeyEdit` keeps every override of a command
  `KeyDefaults` does not know; `Spec::new` starts a command without naming the error type; new module
  `log_file` (`RotatingLog`).
- `burrow-tauri`: the log file is written through `RotatingLog`, so a file a rotation starts is 0600 too
  (rotated files are now `<name>.1.log` … instead of dated names).

### Behavior changes

- Any page command run closes an open `@burrow/ui` menu; a run passed `fromMenuBar` goes ahead under an open
  sheet or popover.
- Rotated log files are numbered (`<name>.1.log` … `<name>.3.log`); the dated ones from before stay in the log
  folder.
- `KeyEdit` keeps every override of a command `KeyDefaults` does not list, `null` included.

### Migration

None.

## 0.3.1 (2026-12-02)

- `@burrow/ui`: single stylesheets import as `@burrow/ui/<path>.css` (`@burrow/ui/menu/menu.css`); the
  export pattern for them never matched.
- `@burrow/ui`: a press on the scrim cancels every sheet by default: `Modal`, `ConfirmSheet` and `confirm()`
  (answers `false`), `PromptSheet` and `prompt()` (answers `null`). `dismissOnScrim={false}`, or
  `dismissOnScrim: false` on the question, keeps a sheet until it is answered.

### Behavior changes

- A press on the scrim cancels every sheet, `confirm()` and `prompt()` included.

### Migration

- Sheets that must not close on a scrim press pass `dismissOnScrim={false}` (`Modal`, `ConfirmSheet`,
  `PromptSheet`) or `dismissOnScrim: false` (`confirm()`, `prompt()`); drop `dismissOnScrim` where it was
  `true`, as that is now the default.

## 0.3.0 (2026-12-02)

- `burrow-core`: `Chord::label` and `binding_label` (the macOS label of a key, as `chordLabel` prints it);
  `opt` reads as Alt.
- `burrow-core`: `JsonStore::try_update`, `in_memory`, `open_repairing` and `open_keeping_dropped`;
  `JsonFile::load_existing` and `keep_copy`.
- `burrow-core`: `write_atomic` syncs the folder after the rename; `write_atomic_keeping_mode` for files in
  folders the owner picked.
- `burrow-core`: new modules `lenient` (per-field serde fallback), `pending` (`PendingReplies`), `launch`
  (`LaunchQueue`) and `paths` (`tilde`).
- `burrow-core`: `KeybindingsStore::open_known` and `retain_known` drop bindings of commands the app no
  longer has; the bus takes a value of the app's own on a command (`Command::with`, `Info::meta`) and one
  check before every run (`CommandBus::guard`).
- `burrow-tauri`: the menu table takes submenus (`Submenu`, also data-driven with an `.empty` line), check
  items whose state comes from data (`Item::checked`) and items without a key (`Item::no_key`); a changed
  list is replaced inside its submenu (`Update::Refill`) instead of rebuilding the bar.
- `burrow-tauri`: the menu's keys rest while a shortcut is recorded (`MenuBar::pause_keys`,
  `plan_with` and `PlanOptions`); `Plan::shortcuts` lists the bindable items for Settings and
  `Plan::check_key` says whether a key can go on a menu item; a key the menu cannot carry shows after the
  label.
- `burrow-tauri`: new modules `settings_window` (`SettingsWindow`), `autostart` and, in debug builds, `dev`.

- `@burrow/ui`: Settings default pages and rows: `ShortcutsPage` (groups, filter, the reassign and refuse
  flow), `AppearanceRow`, `SchemePicker`, `AccentRow`, `TextSizeRow`, `AboutPage`, `DataFolderRow`,
  `LogFolderRow`, `LaunchAtLoginRow`, `DiagnosticsGroups`, `SettingsFilter`, `FixedShortcutRow`, `KeyCaps`,
  `TimeField`.
- `@burrow/ui`: `SettingsWindow` takes `navFooter`; `focusSettingsSearch()`; `ShortcutRecorder` and
  `ShortcutRow` take `onRecordingChange` and `accepts`, the row `removable` and `error`; `Row` and `Switch`
  take `nested`, `Row` an `icon`, `Group` `list`.
- `@burrow/ui`: scroll boxes are defined once: `.scroller--x`, `.scroller--bare` and `scrollRuleProblems` for
  an app's stylesheet test.
- `@burrow/ui`: new `Sidebar` (with a foot slot), `Splitter` and `usePaneSize`, `ShortcutsDialog`, `prompt`
  and `PromptHost`, `useDebounced`, `setFocusFallback`, `withKey`.
- `@burrow/ui`: toasts wait while the window is hidden; a tooltip on an element with `data-command` shows the
  command's key; page commands take `fallbackFor` and `skipInText`; `parseBinding` reads `opt`;
  `installNativeMenuGuard` takes a selector for more editable areas.
- `@burrow/ui`: `PaletteRow` takes `note`, `meta`, `content` and `attributes`; `Palette` takes
  `variant="panel"` and `emptyOnBlank`; `PopUpButton` takes groups, `placeholder` and `mono`; `MenuItem`
  takes `indent`.

### Migration

- `burrow-tauri::menu`: `Entry`, `PlannedEntry` and `Update` have new variants (`Submenu`, `Placeholder`,
  `Refill`), so an exhaustive `match` on them needs the new arms; `Item` and `PlannedItem` have new fields,
  so build them with `Item::new(…)` and read them by field instead of with a struct literal.
- `Palette`: `onRun` gets the event as a second argument (`onRun(row, event)`); a handler that takes only
  the row keeps working. A checked row now keeps its icon and shows its check at the row's end. The `empty`
  text shows only for a query without hits: pass `emptyOnBlank` where it should also show before anything
  is typed.
- Palettes: define `--accent-hue-<hue>` for every hue the app offers in `AccentRow`, and key scheme rules
  so they match any element (`:root, [data-scheme="light"]`, `[data-scheme="dark"]`) where `SchemePicker`
  or `AppearanceRow look="tiles"` is used.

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
`docs/adoption-notes.md`: rename the palette to the token contract, rename the
generic classes to BEM, mount the hosts, replace the app's copies with wrappers.
