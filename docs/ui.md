# `@burrow/ui` reference

Everything the package exports (`ui/src/index.ts`), by folder under `ui/src/`. For an agent in an app: find
the piece here, wrap it once in the app ([adopting.md](adopting.md) → Wrap once, use everywhere), and import
the stylesheets ([Styles](#styles)). Exact props are the exported `…Props` types; this page says what each
piece does and what the app passes.

## Before you build it

Look here first: an app that does not find a piece builds its own, and the copies drift. By task:

| I need | Export |
|---|---|
| The hosts, crash screen and window wiring of a window | `WindowRoot` |
| A toast, an error toast that also logs, an Undo toast | `toast`, `createErrorReporting` (`showError`, `reportUncaught`), `undoToast` |
| `toAppError`, the request helpers (`attempt`, `succeeded`, `refusalOf`) | `createErrorReader`, `createErrorReporting` (or `createRequestHelpers`) |
| A question before something is lost; one line of text | `confirm`, `prompt` (`PromptSheet` to drive one from the app's state) |
| A sheet; a form in a sheet; a labelled field with its error line | `Modal`, `SheetForm`, `FormField` with `fieldErrors` |
| A menu, a context menu, a pop-up button | `openMenu`, `openContextMenu`, `PopUpButton` |
| A popover under a button | `Popover` |
| A command palette, its prefixes, the menus' commands and the Settings pages in it | `Palette`, `parsePrefix`, `menuPaletteRows`, `settingsPaletteRows` |
| A sidebar, its rows and sections | `Sidebar`, `SidebarRow`, `SidebarSection` |
| A filter or search field | `SearchField` (`SettingsFilter` in Settings) |
| A splitter between panes | `Splitter`, `usePaneSize` |
| A view with nothing in it; one that failed to load; its first load | `EmptyState`, `InlineAlert`, `Skeleton` |
| A section that folds | `Disclosure` |
| Back and Forward | `HistoryButtons`, `visit`, `stepBack`, `stepForward` |
| A list's arrow keys; scrolling a row into view | `useListKeys`, `revealIn` |
| Fuzzy matching | `ranked`, `matching`, `rankMatch` |
| Text that edits in place | `InlineText` |
| A switch, a segmented control | `SwitchInput`, `SegmentedControl` |
| A relative time ("5 min ago", "in 3 h"), a status line time | `timeAgo`, `timeFromNow`, `shortWhen`, `setTimeLocale` |
| A clock that ticks while the window shows | `useNow` |
| `12,345`, `1.5 KB`, `3 recipes`; joining class names | `formatCount`, `formatBytes`, `plural`, `classNames` |
| An element's or the window's size | `useElementSize`, `useWindowSize` |
| Listening to a Rust event; ending a subscription | `useListen`, `unlisten` |
| A reload when the window shows again; pausing while hidden | `onShown`, `useDocumentVisible`, `isDocumentVisible` |
| Debounce, autosave, fetch without TanStack Query | `useDebounced`, `useAutosave`, `createAutosave` (in a store), `useApiResult` |
| Page commands with keys; a key's label in a tooltip | `registerPageCommands`, `installPageKeys`, `withKey`, `useBindingLabel`, `data-command` with `TooltipHost` |
| A key's caps; a `?` shortcuts overview | `KeyCaps`, `ShortcutsDialog` |
| A Settings window, its route, keys and search rows | `SettingsWindow`, `useSettingsRoute`, `settingsWindowCommands`, `settingsIndexRows`, `settingsIndexProblems` |
| Settings rows and fields | `Group`, `Row`, `Switch`, `SegmentedRow`, `DrillRow`, `TextField`, `NumberField`, `DraftField`, `DateField`, `TimeField` |
| Settings → Shortcuts | `ShortcutsPage`, `commandShortcutGroups`, `menuShortcutGroups`, `ShortcutRow`, `FixedShortcutRow` (a key listed but not changeable), `ShortcutRecorder`, `withBinding`, `reassignQuestion` (the "take the key from …?" question) |
| Settings → Appearance | `AppearanceRow`, `SchemePicker`, `AccentRow` (`ACCENT_HUES`), `TextSizeRow`, `textSizeCommands` |
| An item's color: swatches in a form, a dot before its name | `AccentSwatches`, `AccentDot` |
| Settings → About, Status | `AboutPage`, `DataFolderRow`, `LogFolderRow`, `LaunchAtLoginRow`, `DiagnosticsGroups`, `statusDiagnostics`, `StatusValue` |
| Scheme, accent and text size; macOS dark in code | `useLook`, `useAppearance`, `applyAppearance`, `useSystemDark` |
| The usage log | `setUsageRecorder`, `recorded`, `recordCommand`, `runVia`, `useRecordedView` |
| A Markdown editor | `MarkdownEditor` (`@burrow/ui/markdown`) |
| TanStack Query defaults, invalidation | `createQueryClient`, `invalidate`, `catchUpOnShow` (`@burrow/ui/query`) |
| Test setup, a mocked `api`, Rust's events, a pop-up button in a test | `resetWindowState`, `installDomStubs`, `mockApi`, `createEventHub`, `choosePopUp` (`@burrow/ui/testing`) |
| The style, palette, contrast and Tauri-import checks | `readSources`, `colorLiteralProblems`, `paletteProblems`, `scrollRuleProblemsIn`, `paletteColors`, `tauriImportOffenders` (`@burrow/ui/testing`) |
| A spinning icon; a row's free room, a text that ends in "…" | the `.spin`, `.spacer`, `.grow-text` classes |

## Conventions

These conventions hold for every piece:

- **Texts.** A component with visible text takes `texts?: Partial<…Texts>`; English is the default, so an
  English app passes nothing. A bilingual app passes its catalog's texts on every render (they may be
  getters).
- **Window state lives in the package.** The open menu, the toasts, the open question and the overlay
  registry are module state behind exported functions (`openMenu`, `toast`, `confirm`, `useOverlays`), not
  part of an app's store. Each has a `reset…`/`close…` function for an app's test setup.
- **One host per window.** `MenuHost`, `Toasts`, `ConfirmHost`, `PromptHost` and `TooltipHost` are mounted once in each
  window's root; the functions above then work from anywhere, also outside React.
- **One host per window.** `MenuHost`, `Toasts`, `ConfirmHost`, `PromptHost` and `TooltipHost` are mounted
  once in each window's root, all of them by `WindowRoot`; the functions above then work from anywhere, also
  outside React.
- **Automation hooks.** `attributes?: DataAttributes` (`data-*` names only) lands on a component's element for
  an app's tests or presenter driver; a `data-*` name Burrow sets itself stays Burrow's.

## Overlays (`overlay/`, `modal/`, `popover/`, `toasts/`, `tooltip/`, `error/`)

| Export | Does | The app passes |
|---|---|---|
| `Modal` | A sheet over a scrim: traps Tab (also from the page under the scrim), returns focus to the opener, Escape closes the topmost overlay only. It is modal: a press on the scrim does nothing unless `dismissOnScrim` is set (a sheet that only shows something) | `onClose`; `labelledBy` or `label`; optional `role="alertdialog"`, `describedBy`, `className`, `dismissOnScrim`, `leaving` (fading out after it closed, from `usePresence`: inert, out of the overlay stack, focus already back), `attributes`, `variant`: `sheet` (padded, the default), `panel` (the surface without padding, laid out by its content), `bare` (no surface, for content with its own card) |
| `confirm(question)` | Asks before something is lost; resolves `true` on the action, `false` on Cancel or Escape (or a press on the scrim with `dismissOnScrim`). A new question answers the open one with `false`; while the open one's `run` is under way, the new one waits until it is answered | `{ title, text, action, cancel?, defaultButton?, items?, safe?, dismissOnScrim?, attributes?, cancelAttributes?, actionAttributes?, run? }`: `cancel` renames Cancel, `defaultButton: "action"` starts focus on the action (Return confirms), `items` lists what the action affects, the button attributes are automation anchors. With `run`, the action runs while the sheet stays open (buttons off, Escape and the scrim ignored, also in a host that mounts again meanwhile); it closes and resolves `true` once `run` succeeds, and a failure shows its message in the sheet to try again or cancel. A `run` that takes over ten seconds can be left with Cancel or Escape (`false`); its end then changes nothing. Asked in a window without `ConfirmHost` (or `prompt` without `PromptHost`), it says so on the console |
| `SheetForm` | A form in a sheet: title, the fields, Cancel and the action; Return submits, Escape and Cancel cancel, a press beside it does not (`dismissOnScrim` is off). A submit that returns a promise holds the buttons off until it settles; a rejection keeps the sheet with what was typed | `title`, `action`, `onSubmit` (the app closes the sheet on success), `onCancel`, `canSubmit?`, `children`, `dismissOnScrim?`, `className?` (`sheet--narrow`), `leaving?`, `attributes?`, `texts: { cancel }` (`SheetFormTexts`) |
| `FormField` | One labelled field: label above, the control, and a line under it for the hint or the error (`role="alert"`) that keeps its height, so nothing moves when an error comes or goes. The control is a render function that gets `{ id, aria-invalid, aria-describedby }` (`FieldControlProps`) | `label`, `children(control)`, `error?`, `hint?` |
| `fieldErrors(error)` | A refused save's field message by path, `{ name: "is taken" }`, for the form's `FormField`s; empty for an error about no field | an `AppError` or null |
| `ConfirmHost` | Shows the question `confirm()` asked; an answered one fades out | `texts: { cancel, failed }` (`failed`: a failure without a message) |
| `ConfirmSheet` | The sheet itself, for a confirmation driven by the caller's own state | `title`, `text`, `action`, `cancel?`, `defaultButton?`, `items?`, `safe?`, `onCancel`, `onConfirm`, `dismissOnScrim?`, `busy?`, `leaveWhileBusy?` (Cancel and Escape still cancel while `busy`), `error?`, `leaving?`, `attributes?`, `cancelAttributes?`, `actionAttributes?`, `texts` |
| `resetConfirm()` | Answers the open question and any waiting one with `false`; for test setup | |
| `askedConfirmation()`, `askedPrompt()`, `shownMenu()` | The open confirm question, prompt or menu, or `null`: for an app's debug hooks, which answer it (`.answer(…)`; a confirm question carries an `id` that differs per question) or run a row (`.entries[i].run()`) once these left the app's store | |
| `prompt(question)`, `PromptHost`, `PromptSheet`, `resetPrompt()` | Asks for one line of text; resolves to the trimmed text, or `null` on Cancel or Escape (or a press on the scrim with `dismissOnScrim`). A blank field disables the action; a new prompt answers the open one with `null`; an answered one fades out | `{ title, label?, value?, action, dismissOnScrim?, attributes?, cancelAttributes?, actionAttributes? }`; the sheet also takes `leaving?`; the host takes `texts: { cancel }` |
| `Popover` | A panel under its button (the button's wrapper is `position: relative`): Escape and a press outside close it, it flips sideways to stay inside its boundary and opens above its button where it does not fit below (as `place` decides for a menu); it places itself again when its size or the window's changes | `label`, `onClose`; `anchor` (the button's ref) or `at: { left, top }` (a point in the window, kept inside it; where it does not fit below the point it opens above the `anchor`, or above the point without one; focus then returns to what had it); optional `boundary` (a selector for an ancestor), `className`, `style`, `leaving` (as `Modal`'s), `attributes`. A popover with `.scroller` scrolls; any other clips to its radius |
| `toast(kind, message, action?)` | Shows a toast; the same plain message while it shows adds to its count. Its time runs only while the window shows, so an error from a tray or CLI action waits for the owner. Returns the id | `kind`: `"success" \| "info" \| "error"`; `action: { label, run, ttlMs? }` |
| `Toasts` | The stack: newest on top, a dismissed toast keeps its slot while the pointer is over the stack, a toast's time stands still while the pointer is over the stack, the focus is in it or its Details are open, errors get a title and a Details toggle; the shadows lie under the whole stack, so none falls on a neighbor | `texts: { somethingWrong, details, hideDetails, dismiss }` |
| `dismissToast(id)`, `shownToasts()`, `useToasts()`, `resetToasts()` | The toast store | |
| `copyWithToast(text, done, failed?)` | Copies `text` and says so in a success toast (`done`), or shows `failed` (`Could not copy`) as an error; resolves whether it copied. Subscribes to nothing, so every row can use it | the toast texts |
| `TooltipHost` | One tooltip per window: takes over every `title`, shows cut-off text in full. It hides on a press, a key, a scroll, the pointer leaving the window and its element leaving the page. An element with `data-command="<page command id>"` gets the command's current key after its text, `Toggle Sidebar (⌃⌘S)`. Cut-off text marked `data-reveals` shows itself whole (it widens on hover) and gets no tooltip | nothing |
| `setFocusFallback(fn)`, `resetFocusFallback()` | Where focus goes when a sheet, popover, palette or menu closes and its opener is gone (the row was deleted): the app focuses its list | once per window |
| `ErrorBoundary` | A crash screen with "Try again" in place of a part that threw, whatever it threw (an `Error`, a string, `null`) | `onCrash(report)` for the log; `resetKey` (the shown page or document: a new value clears the crash screen); `onOpenLog()` adds the hint and the log button; `texts: { title, hint, tryAgain, openLog }` |
| `useWindowErrors(report)` | Reports uncaught errors (the message) and rejected promises (the reason) | a stable `report` callback that toasts and logs |

**Layering.** Every overlay registers itself (`useOverlay`), so Escape and outside presses reach only the
topmost sheet, popover or menu: a menu inside a sheet closes first, the palette over a sheet closes first. The
overlay on top when an event starts answers it, and no other: a press on a sheet's scrim while a menu is open
closes only the menu, and an Escape that closed an overlay never also reaches the page's keys. Focus returns to
the opener; when a sheet replaced another, to the first sheet's opener; when the opener is disabled, to the
window's fallback (`setFocusFallback`).

| Export | Does |
|---|---|
| `useOverlay(kind, ref, active?)` | Registers an app's own overlay (a palette, a picker): `"sheet"`, `"popover"`, `"menu"` (what `MenuHost` registers) or `"float"` |
| `topOverlay()` | The topmost sheet, popover or menu (`{ kind, element }`), or `null`: what Escape and an outside press belong to; a check such as "only a menu is open" reads its `kind` |
| `isTopOverlay(element)` | Whether `element` is the topmost overlay that takes keys; ask it in the overlay's own Escape handler |
| `overlayTakesKeys()` | Whether any sheet, popover or menu is open; page shortcuts stay off while one is |
| `useOverlays()`, `openOverlays()` | The open overlays, oldest first, each `{ kind, element }`; an app with a native layer under the page (Hamster's PDF view) cuts them out of it |
| `resetOverlays()` | For test setup |

A field that records a key combination marks itself `data-recording`; Escape there never closes an overlay.

## Menus (`menu/`)

| Export | Does | The app passes |
|---|---|---|
| `openMenu(entries, at, label?, options?)` | Opens a menu under an element or at a point; again on the same element closes it. `options.search` adds a search field that narrows the rows | `MenuEntry[]`: rows (`MenuItem`), `"separator"`, `{ caption }` |
| `openContextMenu(event, entries, label?)` | A right-click's menu at the mouse | |
| `closeMenu()`, `isMenuOpen()`, `useMenuOpenOn(element)` | The menu state; `useMenuOpenOn` is a button's `aria-expanded` | |
| `MenuHost` | Draws the open menu and its submenus; a closed menu fades out | `texts: { menu, noMatch(query) }`; `keyboardOpened()` when the app tracks input modality |
| `PopUpButton` | A macOS pop-up button on the menu; as wide as its widest choice | `value`, `options: { value, label }[]`, `onChange`; optional `aria-label`, `aria-invalid`, `id`, `disabled`, `className`, `search`, `ref`, `placeholder` (shown while `value` is none of the options), `mono`, `icon` and `caption` (before the value, as on a toolbar), `plain` (no chevron, for a toolbar; it keeps the width of its widest choice). An entry of `options` may be a group `{ caption, options }`; an option with `disabled` is listed greyed and can't be chosen, one with `title` has that tooltip in the menu and one with `attributes` puts them on its menu row; `attributes` on the button |
| `place(placement, size, view)` | Where a floating panel goes: at its place, flipped when it does not fit, then inside the window | |

`MenuItem`: `text`, `run` or `items` (a submenu), and optionally `detail`, `title`, `disabled` (`enabled: false`, deprecated, still works), `checked`
(makes the row a choice), `toggle`, `icon`, `hint` (part of the row's name), `keys` (a stored binding drawn as `⌘⌫` and announced as the row's `aria-keyshortcuts`, not read as part of its name), `danger`, `indent` (levels, for a tree in a menu), `attributes` (`data-*` on the row). `openMenu`'s `options.mono` draws the menu in the data font. A button's menu starts on its checked row, else
its first; a context menu on none. The highlighted row is filled with `--menu-highlight`.

## Controls (`segmented/`, `styles/controls.css`)

| Piece | Use |
|---|---|
| `SegmentedControl` | `label`, `options` (strings), `value` (or `null`), `onChange`; optional `labels` (texts or nodes, a key cap in a segment), `titles`, `disabled`, `disabledOptions` (single options greyed out, keeping their slot), `className`, `attributes` (on the group), `optionAttributes` (per option's button); `keepFocus` (a press leaves the keyboard where it is and no button takes a Tab stop, for a panel view whose field keeps the keys). A `radiogroup` of `radio` buttons (`aria-checked`): one Tab stop, the arrow keys choose, as `SchemeTiles` and `AccentRow` |
| `.btn`, `.btn--primary`, `.btn--danger`, `.btn--quiet` | Push buttons; one filled default button per surface |
| `.icon-btn`, `.icon-btn--tiny` | Icon buttons (give them an `aria-label` or `title`) |
| `.link-btn` | An inline text button in the accent |
| `.input`, `.input--mono` | Text fields |
| `.switch` | On `<input type="checkbox" role="switch">` with a `<label>` |
| `.keycap` | One key of a shortcut |
| `.scroller`, `.scroller--x`, `.scroller--bare` | The one scroll box, see Scroll boxes |
| `.keycaps` | A row of key caps (`KeyCaps`) |
| `.visually-hidden`, `.mono`, `.spin`, `.spacer`, `.grow-text` | Utilities: read by VoiceOver only; the monospace font; an icon turning once per `--motion-spin` (a spinner, a sync arrow); in a row, the free room (`.spacer`) or a text that takes it and ends in "…" (`.grow-text`) |
| `[data-flash]`, `[data-motion-off]`, `[data-restyling]`, `:root[data-window-blurred]` | State attributes: a row's accent wash (`useFlash`; held, not faded, under reduced motion), transitions off for an element and its children, transitions off while the look switches (`applyLook`), the window is not key (`trackWindowFocus`) |

## Motion (`motion/`)

| Export | Does |
|---|---|
| `usePresence(shown, token?)` | Keeps something mounted while it fades out: `{ mounted, state: "open" \| "leaving" }` |
| `usePresentValue(value, token?)` | `usePresence` for something shown while a value is set: `{ value, leaving }`, the last value kept while it fades out, null once gone; the value may be a new object on every render |
| `useGlide(rowRef, scope?)` | A row's children glide to a new place; a new child fades in |
| `useHeightGlide(rowRef, state)` | Children glide to a new height when `state` changes |
| `useListGlide(listRef, options?)` | Rows marked `data-glide="<key>"` glide to a new place, measured in the list's content, so the ref may go on the scroller itself; a row that moves again mid-glide glides on from where it shows; `anchor: "bottom"`, `whenRowsChange`; `rows` (the keys in order or the drawn array, compared with `Object.is`): measures only when it changes, else on every render of the host, a layout pass each, so a long list passes it |
| `useFlash(value)` | True for a moment after `value` changes, for `data-flash={flashing || undefined}`: as long as `--motion-highlight` (1200ms where no stylesheet sets it) |
| `motionMs(token)` | A motion token's duration in ms (0 under reduced motion): `--motion-fast`, `--motion-base`, `--motion-slow`, `--motion-highlight` |

## Keys (`keys/`)

A binding is stored as `Mod+Ctrl+Alt+Shift+Key` (`Mod` is ⌘) and shown with its modifiers in macOS order,
`⌃⌥⇧⌘` then the key (`⇧⌘K`). An app's key handler finds the command for a key press, asks `keyVerdict`, and
on `run` or `swallow` calls `preventDefault` and `stopPropagation`.

| Export | Does |
|---|---|
| `menuCanCarry(binding)` | Whether a native menu item can carry the key: one the menu can name, with ⌘ or ⌃, or F1 to F24. The twin of `burrow_tauri::menu::menu_accelerator`, for a Shortcuts page `refuse` that answers at once |
| `parseBinding(text)`, `formatBinding(chord)` | Reads a stored binding or a Tauri accelerator (`CmdOrCtrl+Shift+Up`, `opt+k`) into a `Chord`, null when it is none; writes the stored form. With ⇧ and ⌘ or ⌃ a shifted character names its US key (`Mod+Shift+>` is `Mod+Shift+.`), as `chordOfEvent` reads the press; `tests/fixtures/keys.json` pins the stored form, label and menu fit that `burrow_core::keys` gives too |
| `chordLabel(chord or text)` | The label for menus, tooltips and Settings: `⇧⌘K`, `⌥↩`, `⌘Space`; empty for no binding |
| `ariaKeyShortcuts(binding)` | A binding in `aria-keyshortcuts` notation (`Meta+Shift+K`); undefined for none |
| `acceptsGlobal(chord)`, `SYSTEM_SHORTCUTS`, `findTakenShortcut(binding, taken)`, `TakenShortcut` | For a system-wide shortcut's row: whether a chord may be one (a key with ⌘, ⌃ or ⌥, or a bare function key; for `ShortcutItem.accepts`), the keys macOS holds system-wide (Spotlight, App Switcher, Screenshot …) as `{ binding, label }`, and which of a list holds a binding in any spelling (for `refuse`). The app registers the key with `burrow_tauri::menu::accelerator`, so it stores Burrow's form |
| `chordOfEvent(event)` | The chord of a key press, null for a bare modifier. With ⌥, a dead key or a non-Latin layout it reads the physical key; ⇧ with ⌘ or ⌃ on a digit or punctuation key gives that key at its US position (`Mod+Shift+1`, `Mod+Shift+.`), whether WebKit reports the shifted character or not |
| `matchesBinding(event, binding)` | Whether the press is exactly this binding |
| `keyVerdict(event, { repeatable, aboveOverlays, skipInText })` | `pass`: the key is not the window's (text composition, a text or recording field, any key of a `skipInText` command in a text field, Return or Space on a focused control, an open sheet, popover or menu unless `aboveOverlays`). `swallow`: a held key of a command that is not `repeatable`. `run` otherwise |
| `typingTakesKey(event)`, `activatesControl(event)`, `isTextInput(target)`, `isRecordingTarget(target)` | The parts of that verdict, for a handler of its own. In a text field only ⌘ and ⌃ combinations and a bare Escape reach shortcuts; in `[data-recording]` nothing does |

## Page commands (`commands/`)

The window's registry of page commands: the actions that live in the page and have a key (`ux.md` → Keys). The
app's Rust bus stays the app's; a menu item reaches a page command through the app's `page_command` listener,
which calls `runPageCommand`. One registry per window, as module state (ADR 0009).

```ts
registerPageScope({ id: "list", label: "In the list", isActive: () => listHasFocus() });
registerPageCommands([{ id: "row:open", title: "Open", scope: "list", defaultBinding: "Enter", run: openRow }]);
setBindingOverrides(await api.keybindings());   // again whenever they change
setPageCommandErrorHandler((error) => toast("error", String(error)));
useEffect(() => installPageKeys(), []);
```

| Export | Does |
|---|---|
| `PageCommand` | `id`, `title` (the app's text, translated or not), `scope?`, `defaultBinding?`, `when?()`, `checked?()` (for the app's menu sync), `repeatable?`, `aboveOverlays?`, `skipInText?` (a ⌘ or ⌃ key that still leaves a focused text field alone, such as ⌘⌫), `fallbackFor?` (the id of another command: this one has that command's key and runs while that one cannot; it has no binding of its own and never counts as a holder), `exclusiveWith?` (ids of commands that never apply at the same time, so they may share a key), `run()` |
| `registerPageCommands(list)` | Adds commands and returns the function that removes them, so a component can offer commands while it is mounted. A second registration of an id covers the earlier one while it is registered; when it is removed, the earlier one answers again. An unknown scope throws |
| `listPageCommands()`, `getPageCommand(id)`, `usePageCommands()` | The commands in registration order, for a palette or a Shortcuts page; the hook renders again when commands or bindings change |
| `registerPageScope({ id, parent?, label, isActive })`, `getPageScope(id)`, `activePageScopes()` | Where a command's key works. A scope is active only while its ancestors are; a command without a scope works in the whole window. `registerPageScope` returns the function that removes the scope again (unless another registration replaced it); commands inside a removed scope stay inactive until it is back |
| `setBindingOverrides(overrides)` | The owner's bindings by command id, replacing the earlier set; `null` means no key |
| `bindingOf(id, custom?)`, `useBindingLabel(id)`, `useBinding(id)`, `withKey(text, id)` | The effective binding in stored form; its label (`⇧⌘K`), live, for buttons and tooltips; the binding shown now in stored form, live, with menu keys (for `KeyCaps`); a text with the key appended, `Toggle Sidebar (⌃⌘S)` |
| `setMenuKeys(keys)` | The keys of commands that live in the native menu, by command id (accelerators in any spelling) or as the `MenuShortcut[]` list Rust sends, replacing the earlier set: `useBindingLabel`, `withKey` and `data-command` tooltips show them for an id that is no page command, and for a page command without a key of its own whose menu item (`page:<id>`) has one |
| `bindingHolders(id, binding, custom?)` | The other commands that hold a binding in an overlapping scope, for the Shortcuts page's "already used by"; commands declared `exclusiveWith` each other share a key without a clash |
| `withBinding(custom, id, binding, from?)` | The overrides with `id` on `binding` (null for no key) and each of `from` left without one, as one change; a key equal to a command's default drops its override, so Reset shows only while a key differs |
| `pageCommandForKey(event)` | The enabled command bound to exactly this key press; the innermost active scope wins |
| `installPageKeys()`, `handlePageKeydown(event)` | Routes the window's keys to the commands by `keyVerdict` (capture phase); returns the remover |
| `runPageCommand(id, { fromOverlay, fromMenuBar })`, `canRunPageCommand(id, …)` | Runs a command by id under the same rules as its key (scope, `when`, no open overlay unless `aboveOverlays`) and says whether it ran. A palette row passes `fromOverlay`; a CLI request, a link and a notification pass `fromMenuBar`, as they are deliberate and come from outside the window. The app's `page_command` listener (a click in the native menu bar) passes neither: the menu greys out what an open sheet holds back (`menuState`), so the flag would only let a stale click through. Every run closes an open `@burrow/ui` menu first |
| `setPageCommandErrorHandler(handler)` | Where a command that threw or rejected is reported; without one it becomes an unhandled rejection (`useWindowErrors`) |
| `resetPageCommands()` | Forgets commands, scopes, overrides and the handler; for an app's test setup |

An action on one item (a project, a row, a file) that the menu bar and the keys run on the current item and a
right-click runs on the clicked one is declared once, in a table both are built from (catalog
`menus-in-the-page`):

```ts
const PROJECT = itemCommands<Project, "project.star" | "project.remove">({
  "project.star": { title: "Star Project", when: (p) => p.available, run: toggleStar },
  "project.remove": { title: "Remove from List", run: removeProject },
});
registerPageCommands(PROJECT.pageCommands(() => currentProject()));
openContextMenu(event, [
  PROJECT.menuItem("project.star", row, row.starred ? { text: "Unstar Project" } : {}),
  "separator",
  PROJECT.menuItem("project.remove", row, { danger: true }),
]);
```

| Export | Does |
|---|---|
| `itemCommands(table)`, `ItemCommand`, `ItemCommands` | A table of item actions by page-command id: `title`, `when?(item)`, `run(item)` and any other `PageCommand` field but `checked`. `pageCommands(current)` makes the page commands, each on the item `current()` returns and disabled while there is none. `menuItem(id, item, extra?)` makes the command's menu row on `item`: its title, `disabled` where `when` refuses the item, `keys` as the command has them now (`bindingOf`, else its `page:<id>` menu key; none while its scope is inactive), and a run on `item` whose failure goes to the error handler. `extra` adds or replaces fields: a label by state, `danger`, an icon |

## Settings (`settings/`)

The Settings window's kit in System Settings layout. The pages' content, the settings themselves and the
window (showing, hiding, ⌘W) are the app's.

```tsx
const pages: SettingsPage[] = [
  { id: "general", title: "General", icon: <Cog size={14} />, component: GeneralPage, rows: GENERAL_ROWS },
  { id: "shortcuts", title: "Shortcuts", group: "Advanced", component: ShortcutsPage, rows: shortcutRows() },
];
<SettingsWindow pages={pages} page={page} onPageChange={setPage} reveal={reveal} texts={t.settings} />
```

| Export | Does |
|---|---|
| `SettingsWindow` | The shell: the page list with its search field, the title strip, the current page. `page` is a page id or `<page>/<detail>` and is the app's state; `reveal={{ row }}` scrolls to a row and washes it once (a new object asks again); a reveal or a picked hit expires once its page is left, and a named row that shows up after its `under` row was revealed is washed where it is, without scrolling; each page's nav button carries `data-page="<id>"` and each row `data-anchor`, for an app's automation; `navFooter` is a node fixed at the foot of the page list, outside its scroller and its search (a profile, a status). A picked search hit keeps its wash when the app clears `reveal` on a page change; a new `reveal` object goes before it |
| `useOpenSettings()` | Opens a page or detail by its address from inside a page, for a row of the app's own that drills down as `DrillRow` does (one with a tile or buttons beside it) |
| `focusSettingsSearch()` | Focuses the search field and selects its text, for an app whose ⌘F arrives from the menu; false when no Settings window is mounted |
| `settingsWindowCommands({ close, scope?, texts? })` | The Settings window's page commands to register: `settings.search` (⌘F, `focusSettingsSearch`) and `settings.close` (Escape, the app's `close`), which leaves Escape to a focused text field and an open sheet or menu. `scope` names the scope active only in Settings, for an app whose windows register every command (`SettingsWindowCommandOptions`, `SettingsWindowCommandTexts`) |
| `SettingsPage` | `id`, `title`, `icon?`, `group?` (runs of the same group share a heading), `intro?`, `keywords?`, `component`, `rows?` (its search index), `detail?` (`title(id)` and a component for a drill-down page with a Back control), `attributes?` (`data-*` on its item in the page list) |
| `SettingsRow` | One index entry: `id` (the row's `anchor`), `title` (its label), `keywords?`, `under?` (the row to reveal while this one is not on the page) |
| `searchSettings(pages, query)`, `resolveSettingsTarget(pages, id)` | The ranked page and row hits for a query; the page and row an id from outside (`app:settings:<id>`) stands for |
| `useSettingsRoute(pages, { initial?, listen?, record? })` → `{ page, onPageChange, reveal, open }` (`SettingsRoute`) | The Settings window's route for `SettingsWindow`: opens at `?page=` (or `initial`), follows each "open at" request from `listen` (the app's `open_settings` event; a row opens its page and is revealed again on every ask, also once its page lists it later) and the owner's picks, which drop the reveal; records `settings/<page>` in the usage log unless `record` is false |
| `settingsIndexRows(texts?)` → `{ about, launchAtLogin }` | The search rows of Burrow's own rows by their default anchors (`about-version`, `about-data`, `about-logs`, `launch-at-login`), for an app's `pages`; `texts` (`IndexRowTexts`) as the rows', so `settingsIndexProblems` finds them alike |
| `settingsIndexProblems(rendered, rows)` | For an app's test: what differs between a rendered page and its index (an anchor without an entry, an entry without its row, a title that is not the label). Empty when they agree |
| `Group`, `Row`, `Switch`, `SwitchInput`, `SegmentedRow`, `DrillRow` | A page's blocks: an inset group with an optional heading (`list` for rows that come from data and have no index entries); a row with label and description left and its control right (`anchor` for the search, `icon`, `nested` to indent it under the switch above); a switch row (`<input type="checkbox" role="switch">`; `SwitchInput`'s `readOnly` shows a value that can't change at full strength, unlike `disabled`); a row that opens a detail page |
| `SettingsFilter` | A filter field for the top of a long page, a `SearchField` at the Settings control height: `value`, `onChange`, `label`, `placeholder?`; Escape clears it first |
| `TextField`, `NumberField`, `TimeField`, `DateField`, `DraftField` | Fields that commit on blur or Return through `onCommit(value)`, which returns nothing or the reason it refuses. A refused value stays in the field with the reason below it; Escape brings the saved value back; an untouched field follows a value changed elsewhere. `NumberField` without both `min` and `max` checks only for a whole number and leaves the limits to the app's save. `DraftField` takes a `className` for its wrapper, for a field outside a settings row; `type="number"` with `min`/`max` (and `texts`) checks a whole number like `NumberField`; `bare` leaves out the wrapper (the input, its suffix and its message, `className` on the input) for a field inside a line of its own |
| `useDraft({ value, onCommit, check?, required?, commitSteps? })` | The same behavior for an app's own input: spread `onChange`, `onBlur` and `onKeyDown` on it, show `text`, and `error` below it |
| `ShortcutRecorder`, `ShortcutRow`, `reassignQuestion` | A control that shows a binding and records a new one on click (`data-recording`; Escape cancels, ⌫ clears, key repeats are ignored) and reports it in stored form (`ref` reaches its button); the row around it with Reset (only off the default) and Remove, each keeping its slot; the question for `confirm()` when another command holds the key |
| `TextField`, `NumberField`, `TimeField`, `DateField`, `DraftField` | Fields that commit on blur or Return through `onCommit(value)`, which returns nothing or the reason it refuses. A refused value stays in the field with the reason below it; Escape brings the saved value back; an untouched field follows a value changed elsewhere. A field removed with a draft (a page change or a closed window by keyboard) commits it when the field's own checks accept it and drops it otherwise. While a save is awaited, a draft is measured against that save: typing the old value back saves it again, Escape shows the draft under way. `NumberField` reads `05` as the saved `5`: nothing is saved and `5` comes back. `NumberField` without both `min` and `max` checks only for a whole number and leaves the limits to the app's save. `DraftField` takes a `className` for its wrapper, for a field outside a settings row; `type="number"` with `min`/`max` (and `texts`) checks a whole number like `NumberField`; `bare` leaves out the wrapper (the input, its suffix and its message, `className` on the input) for a field inside a line of its own |
| `useDraft({ value, onCommit, check?, required?, commitSteps?, same? })` | The same behavior for an app's own input: spread `onChange`, `onBlur` and `onKeyDown` on it, show `text`, and `error` below it. `same(draft, saved)` names a draft that means the saved value under another spelling: it is not saved and the saved spelling comes back. A draft saved by a promise whose answer leaves the value as it was (the app trimmed it) gives way to the saved value on the next blur |
| `ShortcutRecorder`, `ShortcutRow`, `reassignQuestion` | A control that shows a binding and records a new one on click (`data-recording`; Escape cancels, ⌫ clears) and reports it in stored form; the row around it with Reset (only off the default) and Remove, each keeping its slot; the question for `confirm()` when another command holds the key |
| | Recorder and row also take `onRecordingChange(recording)` (the app rests its menu accelerators meanwhile; `false` also when unmounted mid-recording) and `accepts(chord)` (a press it rejects is ignored and recording goes on, for global keys that need a modifier). The row takes `removable={false}` (Reset only, the slot stays) and `error` |
| `FixedShortcutRow`, `KeyCaps` | A key that cannot be changed, as a row of key caps without controls; the caps alone, from a binding |
| `ShortcutsPage`, `ShortcutEdit` | The whole Settings → Shortcuts page and the one edit it hands the app, see below |
| `ShortcutsPage` | The whole Settings → Shortcuts page, see below |
| `commandShortcutGroups(commands, overrides, { order?, title?, windowTitle? })`, `CommandShortcutGroupsOptions` | The page's groups for the page commands, the twin of `menuShortcutGroups`: one per scope (window-wide first unless `order` places it; titled by the scope's `label`, `windowTitle` "In every window"), each row with its key under `overrides` and its default; a `fallbackFor` command has no row |
| `menuShortcutGroups(shortcuts, { oneGroup? })`, `MenuShortcut`, `MenuShortcutGroupsOptions` | The page's groups for the menu's keys: one per menu, rows keyed by command, from `Plan::shortcuts()` as it crosses IPC; `oneGroup: { id, title }` puts them all in one group with the menu as each row's description |
| `AppearanceRow`, `SchemePicker`, `AccentRow`, `TextSizeRow` | The rows of an Appearance page, see below |
| `AboutPage`, `DataFolderRow`, `LogFolderRow` | An About page: the icon, name and a Version row, then the app's rows; the "Data" row with Show Data Folder (`onShow`) and the "Logs" row with Open Log Folder (`onOpen`, `appName` for its description, or `description` in its place, e.g. the folder's path) |
| `LaunchAtLoginRow` | The switch with the family's wording: `appName`, `checked` (what macOS reports; `undefined` while asked, shown off), `onChange`. An `onChange` that returns a promise (the app's call that switches the LaunchAgent) holds the switch at the asked state until it settles, then shows the state it resolves to, or the one before for `null` or a rejection (the app reports its error); a new `checked` replaces what it showed. So the app keeps no state of its own for it |
| `DiagnosticsGroups` | A Status page from data: `groups` of `{ title, anchor?, rows, empty?, action? }` (`empty`: the text in the card while there are no rows, without it an empty group is left out; `action`: a control for the whole group at the card's foot), a row `{ label, description?, value, tone?, copyText?, action?, anchor? }` drawn with `StatusValue`; a row's `anchor` lets the Settings search reveal that row |
| `statusDiagnostics(groups, onRunCommand)` | Rust's `StatusGroup`s as `DiagnosticsGroups` takes them: a row's `command` becomes a button labelled `commandLabel` that calls `onRunCommand(command)` (the app runs it on its bus and reads the groups again) |
| `StatusGroup`, `StatusRow` (types) | A Status page as `burrow_core::status` sends it (`command`, `commandLabel`, `anchor`); an app's generated types name them through the `ts` feature. The page maps each row's `command` to its `action` button for `DiagnosticsGroups` |
| `StatusValue` | A value that copies itself on click and confirms with a toast; ok, warning and error carry an icon, which a copy icon replaces on hover in a slot every tone keeps, so hover moves nothing |

Search: typing replaces the page list with the hits, a row hit as two lines (its page, then its title); Return
or a click opens the page at the row; ⌘F focuses the field; Escape clears it. A status line reads out the
number of hits (`resultCount`) or "No Results" for a screen reader. Texts: `SettingsTexts`,
`FieldTexts`, `ShortcutTexts`, `ShortcutsPageTexts`, `AppearanceTexts`, `AboutTexts`, `LaunchAtLoginTexts`,
`StatusTexts`.

### The Shortcuts page

```tsx
<ShortcutsPage
  groups={groups}                                  // the app's order: [{ id, title, description?, anchor?, rows }]
  holders={(item, binding) => holdersOf(item.id, binding)}   // who else has the key: [{ id, title }]
  refuse={(item, binding) => menuRefusal(item, binding)}     // a reason, or nothing; also a promise
  onChange={(edit) => api.keybindingEdit(edit)}             // one ShortcutEdit, read by Rust as a KeyEdit
  onRecordingChange={(recording) => api.pauseMenuKeys(recording)}
/>
```

A row is a `ShortcutItem`: `id` (also its anchor for the Settings search), `title`, `description?`,
`binding`, `defaultBinding`, and optionally `fixed` (shown as key caps, not changeable), `removable`,
`accepts`. The page owns the flow, so it is the same in every app: a key another command holds asks first
(`reassignQuestion` through `confirm`, so the window needs a `ConfirmHost`) and reports the holders as
`takenFrom`; a reason from `refuse` shows on the row and nothing is saved (a rejected `refuse` shows
`texts.checkFailed`, and only a row's latest attempt counts); Reset runs through the same check; recording
the key a row already has does nothing. Reset and Remove leave the focus on the row's recorder.

Each change reaches `onChange(edit, item)` as one `ShortcutEdit`: `{ action: "set", command, binding,
takenFrom }`, `{ action: "clear", command }` or `{ action: "reset", command, takenFrom }` (a key equal to the
default is a reset). It is the JSON shape `burrow_core::keybindings::KeyEdit` deserializes, so the app's Rust
command takes a `KeyEdit` and calls `KeybindingsStore::apply`: the store applies the edit and the takeovers in
one write against the keys on disk, so the main window and Settings never overwrite each other's changes. The filter at the top narrows by title,
description and group title without reordering (`filter={false}` leaves it out). What stays the app's:
building the rows (page commands, `Plan::shortcuts` from the menu, global keys), their grouping, and saving.

### Appearance rows

Rows, not a page: which of them an app shows and in which groups differs.

| Row | Props |
|---|---|
| `AppearanceRow` | `value`, `onChange`; Automatic, Light and Dark as a segmented control, or `look="tiles"` as miniature windows (Automatic is half light, half dark). `options` adds or relabels choices |
| `SchemePicker` | `label`, `value`, `schemes` (`{ id, label }`), `onChange`: tiles for the scheme of one macOS mode |
| `AccentRow` | `value`, `onChange`; the System swatch first (`withSystem={false}` leaves it out; a `"system"` in `hues` is not shown twice), then `hues` (default `ACCENT_HUES`: orange, gold, red, magenta, purple, indigo, blue, teal, graphite). `labels` for translated hue names (`names`, deprecated, still works). Generic over the app's accent type (`AccentRow<Accent>`), so `onChange` hands back that type |
| `AccentSwatches` | `label`, `value` (a hue or null for none), `onChange`; `hues` (default `ACCENT_HUES`; an entry may be an `AccentSwatch` `{ id, name, background? }` with its own name and paint, a system or shade swatch; a hue given twice shows once, as first given), `labels`, `small`, `attributes`. The swatch row of `AccentRow` without the Settings row, for a project's or database's color in a form or popover: a `radiogroup`, one Tab stop, the arrow keys choose (`AccentSwatchesProps`) |
| `AccentDot` | `hue`, `color?` (`AccentDotProps`): a small dot in the hue's token, or in `color` (a shade), before a name that carries the color; hidden from VoiceOver |
| `TextSizeRow` | `value`, `onChange`; `TEXT_SIZES` (small 12/11, medium 13/12, large 15/14 px) in the shape `applyTextSize` takes; `labels` for translated step names (`names`, deprecated, still works) |
| `textSizeCommands({ current, save, reset, sizes?, texts? })`, `nextTextSize(sizes, current, by)` | The zoom commands for `registerPageCommands`: `zoom.in` (⌘=), `zoom.out` (⌘-), repeating while held, and `zoom.reset` (⌘0), all above overlays. They step through the text sizes (`TEXT_SIZES` by default), stop at either end and save only a changed step; the app applies it with `applyTextSize` |

Two things the app's palette supplies for them. A swatch is filled with `--accent-hue-<hue>`
(`accentHueToken`, `accentHueTokens()` for a palette test), so the palette defines one per hue it offers. A
tile is drawn inside an element with `data-scheme="<id>"` and reads `--window-bg`, `--panel-bg`,
`--fill-hover` and `--accent` there, so the palette's scheme rules must match any element, not only the root:
`:root, [data-scheme="light"] { … }` and `[data-scheme="dark"] { … }`.

## Command palette (`palette/`)

The palette's shell. The app supplies the rows for the current query (ranked with `ranked`, from
`listPageCommands()`, its menu commands and its own searches) and decides what a run does; the shell draws
them and owns the keys.

```tsx
{open && (
  <Palette query={query} sections={sections} loading={searching} onQueryChange={setQuery}
    onRun={(row, event) => { run(row.id, event.metaKey); close(); }} onClose={close} texts={t.palette} />
)}
```

| Export | Does |
|---|---|
| `Palette` | Mounted while open; a panel over the scrim with the search field, sections of rows, an empty text and an optional footer. Registers as a sheet overlay; Escape or a press on the scrim calls `onClose`; focus stays in the field and returns to the opener. A run does not close it. Keys as `useFieldListKeys`: ↑↓ wrap, PageUp/PageDown, Home/End, disabled rows skipped. Every row is drawn (no windowing): a key move renders only the two rows whose highlight changed, which keeps 2,000 rows quick as long as `sections` keeps its identity between the app's renders (`useMemo`); a list that may grow past a few thousand rows is capped by the app, with a row that says more are there |
| `PaletteRow` | `id` (unique among the rows shown), `title`, `note?` (muted, after the title), `detail?`, `meta?` (a node at the right, before the keys), `icon?`, `keys?` (a `chordLabel` text, drawn as key caps), `checked?` (a check in a slot at the row's end, which every row keeps once one row is checkable), `disabled?`, `content?` (a node in place of the title area for a rich row; `title` stays its name), `attributes?` (`data-*` on the row) |
| `PaletteSection` | `caption?`, `rows`; a section without rows is not drawn |
| `parsePrefix(text, prefixes)` → `{ prefix, query }` | The prefix the text starts with (`PalettePrefix`: `char`, `mode`, `label`, `placeholder`, the app's list) or null, and the trimmed query after it |
| `menuPaletteRows(commands, { leaveOut?, keep? })` | One `MenuPaletteRow` per `MenuCommand` Rust sends (`Plan::commands()`: `menu`, `label`, `command`, `key` in the stored form, `enabled`, `checked` for a check item), in menu order: the label as the title, the menu as the detail, the key as key caps, a check item as an option; `command` is what the app runs. `keep` chooses the rows (the enabled commands without it; an app whose page commands check themselves keeps those too), `leaveOut` drops ids (the palette's own command) (`MenuPaletteRowsOptions`) |
| `settingsPaletteRows(pages, { title?, skipRowsOf? })` | One `SettingsPaletteRow` per Settings page (`Settings: Appearance`, `page` the id to open), its keywords and rows' titles in `detail` so a row's name finds its page; the rows of `skipRowsOf` (`["shortcuts"]`) are not searched (`SettingsPaletteRowsOptions`) |
| `PaletteRunEvent` | The click or key press that ran a row, handed to `onRun` (`event.metaKey` for ⌘↩) |
| `PaletteTexts` | `label`, `placeholder`, `empty` |

### Panel view parts

The parts of a view in a panel window that is not the palette (a prompt, a picker, a short form), drawn with the
palette's classes so every view of the window looks like the palette beside it. The field keeps the keys and
`useFieldListKeys` moves the rows' highlight from it, as the palette does; the view is mounted fresh for each
opening, so its field starts with the keyboard.

```tsx
const keys = useFieldListKeys({ rows, idOf: (row) => row.id, onEnter: (row) => row && open(row) });
<PanelInput value={query} onChange={…} onKeyDown={keys.onKeyDown} />
<PanelList>{rows.map((row) => <PanelOption key={row.id} selected={row === keys.active}
  onMouseMove={() => keys.highlight(row)}>{row.title}</PanelOption>)}</PanelList>
```

| Export | Does |
|---|---|
| `PanelPrompt` | The small question above a view; dragging it moves the window. `children`, `className?`, `attributes?` |
| `PanelInput` | The field row: `icon?` (the magnifier without one), `leading?` (between icon and field: chips, a segmented control), `attributes?` on the row; every input prop goes on the field, which takes the focus on mount unless `autoFocus={false}` |
| `PanelList`, `PanelOption`, `PanelCaption` | A listbox of palette rows. `PanelOption`: `selected`, `lead?` (an icon; a row that passes it, even `null`, keeps the slot), `keepFocus` (default true: a press leaves the keyboard in the field), every `li` prop; children are the row's text (`.palette__title`, `.palette__meta`). `leadTone` (`muted`, or `secondary` for a status), `keys` (a key column before the lead, `⌘1`; an empty string keeps the column) and `narrowKeys` (one character). `PanelList` takes `highlight`, the selected row's background for that list (`var(--context-tint)`). `PanelCaption` heads a group |
| `PanelFooter`, `PanelHintItem`, `PanelHint` | The bottom bar: `status?` at the start, `error?` in its place (one live region, mounted while empty: a status is announced politely, an error at once), `children` between, `hints?` at the end as `{ keys: string[], label, onClick?, disabled? }` (key caps, then the label; with `onClick` a button that keeps the focus where it is); dragging it moves the window |
| `useTabTrap(rootRef?)` | Tab and ⇧Tab cycle inside `root` (the page without one) and never leave it: a panel that loses the focus closes. While a sheet is open, the sheet's own trap answers. Stops are what Tab reaches: a tab index of 0 or more, drawn, not inert, editable content included. A view that uses Tab itself calls `preventDefault()` first |

Props beyond the example: `footer` (a node, or a function of the highlighted row, for hints and prefix
buttons with `.palette__prefix` and `aria-pressed`), `onKeyDown(event, activeRow)` (asked first;
`preventDefault` claims the key, e.g. ⌘↩), `runsModifiedReturn` (↩ with ⌘, ⌥, ⇧ or ⌃ runs the highlighted row through `onRun` too, kept while loading like ↩), `variant="panel"` for a palette that is its own window (drawn in
place: no scrim, no overlay, no focus return; the field takes focus again whenever the window does; mount it
fresh for each opening, `key={openings}`, so it starts empty with the field focused),
`emptyOnBlank` (the empty text also before anything is typed; by default only for a query without hits),
`overlay` (a node, or a function of the highlighted row, inside the panel after the rows, placed by the app: a
preview card), `listRef` (the rows' listbox; the highlighted row is its `[aria-selected="true"]` child),
`aside` (a short line at the end of the field's row, a node or a function of the highlighted row, e.g. what the
rows hold), `onHighlight(row)` (the highlighted row each time it changes, for rows or texts that follow it; with the row's
`attributes` the app finds its element, for a card beside it), `attributes` (`data-*` on the panel).

Keys: ↑↓ move over enabled rows and wrap; ↩ runs the highlighted row. While `loading`, the shown rows stay
and a pressed ↩ is kept: it runs the highlighted row once loading ends, unless the query changed meanwhile.
The highlight starts on the first enabled row and starts over when the set of row ids changes.

## Theme (`theme/`)

Which of the app's palettes applies. Burrow sets `data-scheme` and `data-accent` on `<html>` and knows no
scheme or hue name beyond `light`, `dark` and the accent `system`; the palettes that key on them are the
app's. While either changes, `<html>` carries `data-restyling` for one frame, so no color is caught mid-transition.

```ts
applyRememberedAppearance();                         // each window's entry file, before the first render
useAppearance(settings?.appearance, settings?.accent);   // the window root; undefined while loading
useLook({ scheme, accent, textSize: TEXT_SIZES.find((size) => size.id === settings?.textSize) });  // or all three at once
```

| Export | Does |
|---|---|
| `Appearance`, `SchemePerMode`, `SchemeChoice` | The scheme setting: `"system" \| "light" \| "dark"`, or `{ light, dark }` with the app's own scheme names for each macOS mode |
| `applyAppearance(scheme?, accent?)` | Resolves the setting for the current macOS mode and applies it; without arguments, Automatic with the system accent |
| `followAppearance(scheme?, accent?)` | Applies it and again whenever macOS switches mode; returns the stop function. For a window without React |
| `useAppearance(scheme?, accent?)` | The same as a hook for a window root, before paint. A loaded `scheme` is remembered for the next window; while `scheme` is undefined (the settings are loading) the remembered look stays |
| `applyRememberedAppearance(scheme?, accent?)` | The look the last window remembered, else the given defaults, applied before the first render, so a window with a stored Dark scheme or another accent never paints the defaults first |
| `rememberAppearance(scheme, accent?)`, `rememberedAppearance()`, `RememberedAppearance` | Keep and read that look (`localStorage`, per app); for a window without React that follows the settings itself |
| `useLook({ scheme?, accent?, textSize? })` (`Look`) | A window root's one call for its look: `useAppearance(scheme, accent)` and the text size step (`applyTextSize`), before paint; a part left undefined while the settings load keeps what shows |
| `useSystemDark()` | Whether macOS is in Dark Mode, re-rendering when it switches, for code that cannot read the palette (an editor's light or dark base) |
| `resolveScheme(choice, systemDark)`, `systemIsDark()` | The scheme name for a mode, for previews and code outside CSS |
| `applyLook(scheme, accent?)` | Sets an already resolved scheme and accent, under the `data-restyling` guard |
| `applyTextSize({ ui, data })` | Sets `--ui-font-size` and `--data-font-size` in px for a Text size setting; the size table is the app's |
| `SYSTEM_ACCENT` | `"system"`: the accent that follows macOS; what it looks like is the app's `[data-accent="system"]` rule |

## Query helpers (`query/`, imported from `@burrow/ui/query`)

For the apps that read through TanStack Query. It is an entry point of its own with an optional peer
dependency (`@tanstack/react-query` ^5), so an app without it never loads it. Reads change only through the
app's events: nothing retries, goes stale by time or refetches on focus.

```ts
export const queryClient = createQueryClient({ onError: (error, query) => showReadError(error, query) });
// in the window root, beside the app's event listener:
useEffect(() => catchUpOnShow(queryClient), []);
listen("tasks_changed", (event) => invalidateEvent(queryClient, INVALIDATIONS, "tasks_changed", event.payload));
```

| Export | Does |
|---|---|
| `createQueryClient({ onError })` | The window's client: `staleTime: Infinity`, no retry, no refetch on focus or reconnect. `onError` gets every failed read unless the query has `meta: { quiet: true }` (a page that shows the failure itself) |
| `invalidate(client, keys)` | Marks every query under one of the keys stale and refetches the shown ones. A read that is running is not restarted but runs once more after it settles, so no change is lost and a burst of events costs one more read. A hidden window fetches nothing. Keys of plain values are matched by hash, so a large cache costs one pass |
| `catchUpOnShow(client)` | Refetches what went stale while the window was hidden when it shows again; returns the remover. Without it a hidden window never catches up |
| `refreshed(client, keys)` | `invalidate` that resolves once the shown queries have read again, reruns included: a form that closes on fresh lists awaits it. Resolves at once in a hidden window |
| `invalidateEvent(client, table, event, payload?)`, `Invalidations<E, P>`, `InvalidationKeys<P>` | A table from event names to the keys they invalidate, each fixed or a function of the event's payload (`({ day }) => [["day", day]]`), and the call for the app's listener. The pattern for every event-driven read |
| `ReadMeta` | The `meta` of a query: `quiet`, and `failure` (a label for the app's report). Burrow owns TanStack's `Register` declaration. A type, not an interface, so a misspelt key fails to compile; it cannot be augmented |

## Markdown editor (`markdown/`, imported from `@burrow/ui/markdown`)

CodeMirror 6 with Markdown, as in Obsidian's source mode: the syntax stays visible and dimmed. An entry point
of its own with optional peer dependencies (`@codemirror/autocomplete`, `commands`, `lang-markdown`,
`language`, `state`, `view`, `@lezer/highlight`), so an app without an editor never loads CodeMirror.

```tsx
<MarkdownEditor value={text} onChange={setText} label="Comment" placeholder="Write in Markdown…"
  keys={{ link: "Mod-k" }} mentions={{ items: (query) => people(query) }} cspNonce={nonce} />
```

| Export | Does | An app passes |
|---|---|---|
| `MarkdownEditor` | The editor. A new `value` from outside changes only the differing span, so the cursor and the undo history stay and `onChange` is not called; a `value` the editor reported earlier (the app's state lagging behind the typing) never replaces what was typed since; `readOnly` shows the text without letting keys, todo clicks or `format` change it; a new `documentKey` starts a fresh editor and history. Tab and ⇧Tab indent; a click on a todo's box ticks it; block quotes get a bar and a tint; `@` opens the mention list when `mentions` is given (rows look like a Burrow menu) | `value`, `onChange`, `label`; optional `documentKey`, `placeholder`, `onBlur`, `autoFocus`, `keys`, `highlight`, `clickableTasks` (default on), `mentions`, `cspNonce`, `extensions`, `className`, `readOnly`, `ref` (`MarkdownEditorHandle`: `focus()`, `requestMeasure()`, `format(action)` runs a `MarkdownAction` (`bold`, `italic`, `underline`, `task`, `link`) as its key does, for a toolbar or a page command, `undo()`, `redo()`; each says whether it changed something) |
| `MarkdownKeys` | The formatting keys in CodeMirror's notation; null leaves an action without a key. Defaults: bold `Mod-b`, italic `Mod-i`, task `Mod-l`, underline and link none (⌘K is the palette's in every app; an editor that takes it does so knowingly) | `keys={{ underline: "Mod-u" }}` |
| `MentionSource`, `MentionItem` | `items(query)` returns the rows for the text typed after the trigger (`@` by default, `trigger` to change it), sync or async; a row's `insert` replaces the trigger and the typed text (default `<trigger><label>`), `detail` shows muted at its end | a function reading the app's list |
| `DEFAULT_HIGHLIGHT` | The highlight: headings, bold, italic, code, quotes and links styled, markers in `--text-muted`; only contract tokens | its own `TagStyle[]` for colored markup, as a module constant (a new array starts a new editor; so does a new `extensions` array) |
| `toggleWrap`, `toggleTask`, `toggleUnderline`, `toggleLink`, `taskBox`, `textChange`, `Edit` | The formatting as pure edits of text and selection: bold/italic wrap or unwrap; a line becomes a todo, a list item (bulleted or numbered) gains a box, a todo is ticked; underline as `<u>…</u>`; a link unwraps to its text, a selected URL becomes `[](url)`, other text `[text]()`; the one change between two texts | for its own commands or tests |

The look is an editor theme, not a stylesheet: CodeMirror injects its styles outside any cascade layer, where
they would beat `@layer burrow`. It reads the contract's colors and the metrics; the frame around the editor
(border, padding, height) is the app's, on `.markdown-editor` or its `className`. CodeMirror injects
`<style>` elements: a Tauri app drops `style-src-elem 'self'` from its CSP and keeps `style-src
'unsafe-inline'` (catalog `hardened-runtime`, Options); `cspNonce` is for a page whose server hands it a
nonce, which Tauri does not.

## Shell pieces (`sidebar/`, `search/`, `views/`, `splitter/`, `shortcuts/`)

| Export | Does | The app passes |
|---|---|---|
| `Sidebar` | The main window's sidebar column: a drag strip with an optional `header`, the scrolling body, and a `footer` fixed at the foot under a hairline (a profile switcher, a status, the Settings button). Width and collapsing stay the app's. `strip={false}` drops the drag strip (a sidebar under a toolbar); `scroll={false}` leaves the scrolling to the children (a fixed head per panel) | `children`, `header?`, `footer?`, `strip?`, `scroll?`, `className?`, `attributes?`, `texts: { label }` |
| `Splitter` | The drag edge between two panes: drag, ←→ or ↑↓ in steps of 16 (a held arrow resizes live and commits once, when let go), Home and End to the limits, double-click to reset; a drag whose button came up unseen (the window lost the pointer) ends and commits; a `separator` with its value for assistive tech. While one is dragged, the resize cursor holds over every pane and no text is selected | `axis`, `size`, `min`, `max`, `onResize` (live), `onCommit` (once, on release), `onReset?`, `paneAfter?` (the pane it sizes comes after it), `label`, `attributes?` |
| `usePaneSize({ stored, fallback, min, max, onStore })` | The size state behind a `Splitter`: live while dragging, else the stored size clamped or the fallback (also for a stored size that is not a finite number); `onStore` saves it | |
| `SidebarRow` | One sidebar row: icon, ellipsized label, trailing count (a number shows as a pill that keeps its size) or key cap. The selected row is `aria-current="page"`, the one marker the family uses; hover and selection change colors only. Its height and selected fill are `--sidebar-row-h`, `--sidebar-selected` and `--sidebar-selected-text` (the accent where the app wants it) | `label`, `onSelect`, `icon?`, `trailing?`, `selected?`, `dimmed?` (faint, still selectable), `onContextMenu?`, `title?`, `attributes?` |
| `SidebarSection` | A titled group of sidebar rows (`role="group"` named by the title) | `title`, `children`, `action?` (beside the title: an add button) |
| `SearchField` | A search or filter field: a leading icon and a bare input in one frame. The first Escape clears it; with nothing to clear Escape is the window's. `SettingsFilter` is one | `value`, `onChange`, `label` (also the placeholder), `placeholder?`, `icon?` (`null` for none), `onEnter?(value, backwards)` (↩, ⇧↩), `status?` (at the end, "3 of 12"), `inputRef?`, `className?`, `attributes?` |
| `Skeleton` | A view's first load: blank for `--motion-delay`, then bars that fade in and breathe (still under reduced motion), so a fast load shows nothing; a `status` VoiceOver reads. Only at launch: later loads keep the previous view | `lines?` (3), `compact?`, `label?` ("Loading…") (`SkeletonProps`) |
| `EmptyState` | A view or list with nothing to show yet, centered in its place, fading in | `title`, `text?`, `icon?`, `children?` (its one action) |
| `Disclosure` | A titled section whose body folds: the head is one button with `aria-expanded`, the chevron turns, the section glides to its new height. Controlled; remembering the fold is the app's | `title`, `open`, `onToggle(open)`, `children`, `aside?` (at the head's end, outside the toggle), `attributes?` |
| `HistoryButtons` | Back and Forward: each runs its page command and shows its key in the tooltip (`data-command`); a button with nowhere to go stays in place, disabled | `back`, `forward` (command ids), `canBack`, `canForward`, `texts: { back, forward }` (`HistoryButtonsTexts`) |
| `InlineAlert` | A view or page that failed to load, in its place: an icon, what failed, an optional detail and retry button | `title`, `children?`, `action?: { label, run }`, `className?` |
| `InlineText` | Text that turns into a field on click: ↩ (⌘↩ when `multiline`) or leaving saves, Esc keeps the old value, the focus returns to the text; leaving the app keeps the field open. The field stops clicks, so it works inside a clickable row or tab. The text is a button named "label: value" (the label alone while empty), the field is named by the label | `value`, `label`, `onSave(text)` (trimmed, only when changed; returns nothing, or the reason it refuses, also as a promise: the field stays open with the reason under it), `placeholder?`, `multiline?`, `required?` (an emptied field saves nothing), `readOnly?`, `editing?` and `onEditingChange?` (edit mode held by the app, for a Rename command), `className?` |
| `ShortcutsDialog` | The `?` overview: every command that has a key now, grouped by the scopes active when it opened, innermost first | `onClose`, `scopes?` (the scopes whose keys it shows; the ones active when it opens without it), `scopeLabel?(scope)`, `attributes?`, `texts: { title, close, window }` |

## Lists (`list/`)

| Export | Does |
|---|---|
| `useFieldListKeys(options: FieldListKeysOptions)` → `FieldListKeys` (`{ active, highlight, onKeyDown, keyMoves }`) | The highlight of a list whose keys come from a text field that keeps the focus (a panel view, the palette's own core), over `rows` told apart by `idOf`: `onKeyDown` goes on the field; ↑↓ move the highlight (wrapping unless `wrap: false`), PageUp/PageDown by `pageSize` (8), Home/End to the ends, skipping `isDisabled` rows; ↩ runs `onEnter(row, event)` once per press. Keys with ⌘, ⌃ or ⌥, keys already handled (`preventDefault`, so the view's own keys go first) and the key ending an IME composition are left alone. Without `active` the hook holds the highlight and starts over at the first enabled row when other rows show; with `active` and `onHighlight` the view holds it. `allowNone`: no highlight is a place before the first row (an address bar's own text). `highlight(row)` is for the pointer; `keyMoves` goes up with each key move, for an effect that scrolls the highlighted row into view |
| `useListKeys({ list, rows, selected, idOf, textOf, select, onEnter?, primary? })` | A selectable list's keys, for a list that takes the focus itself (a panel view whose field keeps the keys uses `useFieldListKeys`): ↑↓ move the selection (clamped; the first row when none is selected) and focus the list, unless a field, a menu, a dialog or an overlay that takes keys has them. Only the list that holds the focus (itself or a row inside it) answers; with the focus in no list, the `primary` one does (default true: with two lists in a window, give the others `false`). While the list has the focus, letters typed in quick succession select the next row whose `textOf` starts with them (case and accents do not count), and ↩ runs `onEnter` once per press. Keys with ⌘, ⌃ or ⌥ stay with the page commands |
| `revealIn(scroller, element)` | Scrolls only `scroller` just far enough to show `element` on both axes (a tab in a tab bar, a row in one of several lists), at once, so it lands in a background window too |
| `visit(history, place, now, rules)`, `stepBack`, `stepForward`, `emptyHistory()` | Back and forward (⌘[ ⌘]) as pure functions over `History<P>` the app holds in its store. `rules.same` says when a visit changes nothing; `rules.settles(from, to)` marks a move that, within `settleMs` (800) of the last, replaces it, so ↑↓ through a list is one step back; `maxBack` (100; 0 keeps none) places are kept. A step returns null when there is nowhere to go |

## Usage log (`usage/`)

The page's half of the usage log (catalog `usage-log`, `burrow_core::usage`): the page reports what only it
sees, Rust cleans and writes it. One recorder per window, as module state (ADR 0009); without one nothing is
recorded.

| Export | Does |
|---|---|
| `setUsageRecorder(record)` | Sets what hands an event to Rust, the app's `usage_record` command (`(e) => api.usageRecord(e)`); null takes it away, for test setup |
| `recordUsage(event)` | Records one `UsageEvent`; a recorder that throws or rejects never reaches the page. The app's request helpers record `{ event: "error", kind }` for every failure the owner sees |
| `recordCommand(id)`, `runVia(via, run)` | Records a page command as started by its key, or by the `via` of the surrounding `runVia` (`"palette"` for a palette row). `runVia(null, …)` records nothing: the app's `page_command` listener wraps its run in it, since Rust recorded the menu click already. The app records in one wrapper around the commands it registers, so a new command needs no code of its own |
| `recorded(command)` | That wrapper: the same command (any shape with `id` and `run`), calling `recordCommand(id)` before each run; `registerPageCommands(commands.map(recorded))` |
| `useRecordedView(route)` | Records the kind of page shown (`list/board`, `settings/shortcuts`) each time it changes; null records nothing. Never which item or list |
| `useRecordedOverlays()` | Records each sheet and popover (menus too) opening and closing by its kind, from the overlay registry; once per window |
| `UsageEvent`, `UsageVia`, `UsageLaunchHow`, `UsageWindowAction`, `UsageOverlayAction` | The event types, as `burrow_core::usage` serializes them; with the crates' feature `ts` the app's generated types name these |

## Window and helpers (`window/`, `rank/`, `styles/`)

| Export | Does |
|---|---|
| `trackWindowFocus()` | Keeps `data-window-blurred` on `<html>` while the window is not key; returns the stop function |
| `WindowRoot` | What every window has around its page, so none misses a step: `ErrorBoundary`, `MenuHost`, `ConfirmHost`, `PromptHost`, `Toasts`, `TooltipHost`, `useWindowErrors`, `useRecordedOverlays`, `trackWindowFocus`, `installNativeMenuGuard`, `setPageCommandErrorHandler` and `setFocusFallback` (both taken away on unmount). The app still calls `useAppearance` and sets the usage recorder. It takes `onError` (`reportUncaught`); optional `onCommandError`, `onCrash`, `onOpenLog`, `focusFallback`, `editable` (the native-menu guard's), `menuKeyboardOpened`, `texts: { crash, menu, confirm, prompt, toasts }` (`WindowRootTexts`) |
| `installNativeMenuGuard(root?, editable?)` | Suppresses the WebView's own context menu outside text fields; `editable` is a selector for the app's other editable areas (a code editor) |
| `useDebounced(value, ms, { maxWaitMs }?)`, `DebounceOptions` | The value once it has stopped changing for `ms`, or at most `maxWaitMs` after the first change it has not settled yet, so steady typing still sends |
| `useAutosave({ delayMs, maxWaitMs?, save, onError })` → `{ change, flush, reset, isDirty }` | Saves a draft `delayMs` after its last change, and during steady changes at least every `maxWaitMs`; saves run one at a time, a failed one stays dirty and is tried again with the next change or `flush`. A draft goes to the `save` passed when it was made, also when it is saved after the document changed; `reset` drops it, also while it waits behind a running save. A waiting draft is saved at once when the window hides, the page unloads or the component unmounts. `isDirty()` is true from a change until its save is through, so a close handler that sees false loses nothing |
| `createAutosave(options)` → `StandingAutosave` (`Autosave` plus `dispose()`) | The same autosave outside React, for a store slice that saves the window layout: it reads `options` at each change, saves on hide and unload, and counts for `flushAutosaves` until `dispose()`, which saves a waiting draft first |
| `flushAutosaves()` | Saves the waiting draft of every mounted `useAutosave` and every `createAutosave` not disposed now and resolves once every save, running ones included, is through: await it in the app's close or quit handler |
| `useApiResult(key, fetcher, { toError?, onError?, keepData?, delayMs? })` → `{ state, data, error, reload }` | For an app without TanStack Query: fetches whenever `key` changes (`null` fetches nothing), drops a reply for a superseded key or after unmount; `keepData` keeps the last data while the next key loads |
| `useNow(tickMs = 30000, live = true)` | The current time in ms, renewed every `tickMs` while `live` and the window shows, and at once when it shows again: a relative time or a running timer that does not tick hidden |
| `useElementSize(ref)`, `useWindowSize()` | An element's size `{ width, height }` (`Size`), null before it is measured; a hidden element (0 wide) keeps its last size. The window's inner size |
| `useListen(subscribe, handler)`, `unlisten(subscription)` | Listens while mounted: `subscribe(handler)` (Tauri's `listen` bound to an event, an `api.onSomething`) resolving to the stop function (`Subscription`); the latest `handler` gets each event, and unmounting ends the subscription even while it is still being set up. `unlisten` is the same ending outside React; a subscription that failed is ignored |
| `onShown(callback)` | Calls `callback` each time the window shows again (a reload of what may have changed); returns the stop function |
| `undoToast(message, undo, label = "Undo")` | A success toast saying what changed, with a button that runs `undo`; returns the toast's id |
| `useAutoGrow(ref, value)` | Fits a text area's height to its text whenever `value` changes, and when its lines rewrap: the field's width changes (a splitter, the window) or the text size does (`applyTextSize`); its CSS `min-height` and `max-height` still bound it, so a long text scrolls past the max |
| `useLaunchEvents({ listen, ready, handle, onError })` | What a launch, a second launch or a deep link asks of the page, one event after the other: it listens first, then calls `ready` (the app's command behind `LaunchQueue::listen`) so Rust hands over what it held; StrictMode's discarded mount neither handles nor asks. `onError(error, stage)` names the step that failed (`LaunchStage`: `listen`, `ready` or `handle`). The Rust half is in [crates.md](crates.md) → `launch` |
| `timeAgo(when, options?)`, `shortWhen(when, options?)` | "just now", "5 min ago", "3 h ago", then the short date; and for a status line "at 14:02", "yesterday at 09:12", "on 3 Nov at 09:12"; a date of another year carries its year ("3 Nov 2023"); a time that does not parse gives `texts.unknown` ("—"). `options`: `now`, `timeZone` (whose calendar days count, e.g. the owner's from Rust), `locale`, `texts` |
| `timeFromNow(when, options?)` | A span in steps without dates, rounded, before or ahead of now: "just now" (under 45 s), "5 min ago", "in 3 h", "12 d ago", "2 mo ago", "1.5 y ago"; a span that rounds up to the next unit takes that unit ("1 h", not "60 min"); "—" (`texts.unknown`) for a time that does not parse; for lists where a date would be noise (snapshots, history). `options`: `now`, `texts` (`TimeFromNowTexts`) |
| `setTimeLocale(locale)` | The locale both format in when a call passes none; set once at startup so dates don't follow the webview's language. `undefined` goes back to the webview's |
| `createRequestHelpers({ messageOf, fieldMessageOf?, report? })` | The app's `fail(error, failure)`, `attempt(call, failure)` (a rejection shows as `failure: <reason>` and resolves to null), `succeeded(call, failure)` (the same for a call without a value: true or false) and `refusalOf(error, failure)` (a commit field's answer: the field's own message from Rust, else `failure`, shown too), built once from how the app's errors read; `report` defaults to an error toast |
| `createErrorReader(kinds, fallback)` | Builds the app's `toAppError(e)`: a value whose `kind` is in `kinds` (a `Record<ErrorKind, true>`, so the compiler checks the list) passes through with its other members and a text `message`; an unknown kind, an `Error` or anything else becomes `fallback` with its message. `AppError<K>` is `{ kind, message, field? }` as `burrow_core`'s error JSON reads, `AppErrorField` is `{ path, message }` |
| `createErrorReporting({ readError, log, texts? })` | The app's one way to show a failure: `showError(error, label)` toasts `label: <message>`, records the kind in the usage log and writes `label (kind)` to `log`, never the message (Rust logged the whole error; the message may carry the owner's content). `reportUncaught(error)` is the same for `useWindowErrors` (logged as `Uncaught error (kind)`, `texts.uncaught`). It carries the request helpers (`fail`, `attempt`, `succeeded`, `refusalOf` with the field's own message from `field`); a failing log never surfaces. `ErrorReporting` is its type |
| `formatCount(n)`, `formatBytes(bytes)`, `plural(n, one, many)` | `12,345` whatever the Mac's region; `1.5 KB` in binary units, one decimal past bytes; `1,204 recipes` |
| `classNames(...names)` | Joins the class names that are set; `false`, `null`, `undefined` and `""` drop out |
| `scrollRuleProblems(css, file?)` | For an app's stylesheet test, see Scroll boxes below |
| `isDocumentVisible()`, `useDocumentVisible()` | Whether the window shows; background work pauses while it does not |
| `ranked(items, query, text)`, `matching(…)`, `rankMatch(label, detail, query)`, `fold(text)` | Fuzzy ranking for palettes and searches; case, accents and the query's outer spaces do not count (`rankMatch` folds its query itself) |
| `rankIndex(items, text)` → `RankIndex<T>` | The items' texts folded once, with `ranked(query)` and `matching(query)`: build it when the items change (`useMemo`) and ask it on each keystroke, for long lists |
| `contrastRatio`, `hexToRgb`, `over` | WCAG contrast, for an app's palette audit; `hexToRgb` reads `#rgb` and `#rrggbb` and throws on anything else |
| `PALETTE_TOKENS` | The names of the token contract, for an app's palette test |

## Types

The shapes the functions and components above take and hand back, by area. Every component's props, texts
and options are its `…Props`, `…Texts` and `…Options` types.

| Area | Types |
|---|---|
| Overlays | `Question` (what `confirm` asks), `Confirmation` (the open one, with `id` and `answer`), `PromptQuestion`, `OpenPrompt`, `Toast`, `ToastKind` (`"success"`, `"info"`, `"error"`), `ToastAction`, `Overlay` and `OverlayKind` (a sheet, a popover, a menu or a float in the overlay registry) |
| Menus | `OpenMenu` (the shown menu: `id`, `entries`, `at`), `MenuAt` (a point or an element), `Placement` and `Box` (where a menu or submenu goes), `PopUpOption`, `PopUpGroup` (choices under a caption) |
| Keys and commands | `KeyLike` (the part of a key event a chord is read from), `KeydownLike`, `KeyVerdict` (`run`, `swallow` or `pass`), `PageKeydown`, `PageScope` (a view, a panel or a window), `BindingOverrides` (the owner's keys by command id), `PageCommandErrorHandler` |
| Settings | `AppearanceOption`, `AccentHue`, `TextSize` (the two px sizes), `TextSizeName`, `TextSizeStep`, `SettingsTarget` and `SettingsMatch` (the Settings search), `SettingsReveal` (a row to open the page at), `ShortcutGroup`, `ShortcutHolder`, `Reassignment` (a key taken from other commands), `DiagnosticGroup`, `DiagnosticRow`, `StatusTone`, `FieldCommit` and `FieldVerdict` (a field's save and its answer) |
| Hooks and lists | `ApiResult` (`loading`, `loaded` or `failed`, with the last data), `Autosave` (`change`, `flush`, `reset`, `isDirty`), `RequestHelpers` (`fail`, `attempt`, …), `HistoryRules` (when two places are the same step), `PaneSize` |
| Motion and styles | `MotionToken`, `Presence` (`open` or `leaving`), `PaletteToken` (a token every palette defines), `Rgb` (for the contrast audit) |
| Other doors | `ReadErrorHandler` (`@burrow/ui/query`), `MarkdownEditorHandle` (`focus`, `requestMeasure`; `@burrow/ui/markdown`), `EventHub` (what `createEventHub` returns; `@burrow/ui/testing`) |

## Styles

The package ships plain CSS beside the code. Nothing imports it from TypeScript: the app imports it once,
in its style entry, **after its palettes and before its own stylesheets**, so the cascade stays an explicit
list.

```ts
import "./palettes/light.css"; // the app's values for the token contract
import "./palettes/dark.css";
import "@burrow/ui/styles.css"; // every shared stylesheet, in order
import "./shell.css"; // the app's own
```

`@burrow/ui/styles.css` is `ui/src/styles/index.css`; single files are importable too
(`@burrow/ui/styles/controls.css`, `@burrow/ui/menu/menu.css`, any `ui/src/<path>.css` as
`@burrow/ui/<path>.css`) in the order `index.css` lists them.

**Burrow's rules are in the `burrow` cascade layer.** Every shared stylesheet wraps its rules in
`@layer burrow`, so any unlayered rule of the app wins over them, whatever its specificity: an override needs
no `!important` and no longer selector, and an app imports `styles.css` whole even while its own `.sidebar`
still exists (Burrow's properties still apply where the app's rule sets none). The flip side: an app's
element rules (`button { … }`, `input { … }`) now beat Burrow's classes too. An app keeps such resets below
Burrow by putting them in a layer declared first:

```css
@layer reset, burrow;
@layer reset {
  button { font: inherit; }
}
```

**The palette is the app's.** Shared CSS never holds a color: it reads the tokens of `PALETTE_TOKENS`
(`ui/src/styles/contract.ts`), which the app defines for both schemes. `tests/styles.test.ts` keeps the
package to that; an app's palette test checks that every contract token is defined.

| Group | Tokens |
|---|---|
| Text | `--text`, `--text-strong`, `--text-secondary`, `--text-muted`, `--text-on-accent`, `--danger-text`, `--positive-text`, `--warning-text` |
| Surfaces | `--window-bg`, `--panel-bg`, `--sidebar-bg` (the main window's sidebar and the Appearance tiles' sidebar), `--fill-subtle`, `--fill-hover`, `--fill-pressed`, `--scrim`, `--tooltip-bg`, `--tooltip-text`, `--tooltip-border` |
| Controls | `--control`, `--control-pressed`, `--control-shadow`, `--field`, `--field-line`, `--knob` |
| Lines | `--border`, `--hairline` |
| Accent | `--accent`, `--accent-text`, `--focus-ring-color` (a color; `--focus-ring` was a color in one lineage and a whole shadow in the other) |
| Shadows | `--shadow-popover`, `--shadow-raised` |

The fonts are no palette tokens: `--font-ui` (the system font) and `--font-mono` (SF Mono) have defaults in
`base.css`, which an app overrides on `:root` like a metric.

**Metrics are Burrow's defaults.** `ui/src/styles/metrics.css` sets sizes as tokens an app may override on
`:root` after the import. Every size in Burrow's stylesheets is a multiple of `--px` (1px), hairlines and
focus rings excepted; an app whose chrome scales with its text size sets `--px: calc(1rem / <its base size in px>)` once (`calc(1rem / 14)` for a 14px root, `calc(1rem / 13)` for 13px) instead
of restating the tokens. `TEXT_SIZES` is the one table of text size steps; an app imports it rather than
keeping its own:

| Token | Default | For |
|---|---|---|
| `--px` | 1px | the unit of every other size |
| `--ui-font-size`, `--fs-body`, `--fs-meta`, `--fs-caption` | 14 / 13 / 12 / 11px | text sizes; `applyTextSize` sets `--ui-font-size` |
| `--control-h`, `--keycap-h` | 22px, 16px | control heights |
| `--radius-sm`, `--radius`, `--radius-lg` | 6 / 10 / 12px | corners |
| `--space-1` … `--space-4` | 4 / 8 / 12 / 16px | gaps and paddings |
| `--sheet-place`, `--sheet-inset`, `--sheet-width`, `--sheet-drag-height` | `center`, `24px 16px`, 480px, 40px | where sheets sit |
| `--toasts-inset`, `--toasts-lift` | 20px, 0px | the toast stack's distance from the corner; how much higher it sits over a bar at the window's bottom (a status bar's height; the stack glides when it changes) |
| `--menu-row-h`, `--menu-highlight`, `--menu-highlight-text`, `--menu-indent-step` | 26px, the accent, the text on it, see `metrics.css` | menus |
| `--sidebar-strip-h`, `--sidebar-footer-h`, `--sidebar-inset`, `--splitter-grab` | see `metrics.css` | the sidebar's strip, foot and inset; how wide a splitter's grab area is |
| `--settings-nav-foot-h`, `--settings-nested-indent`, `--settings-tile-width`, `--settings-tile-height`, `--settings-swatch-size`, `--settings-about-icon-size`, `--settings-field-time-width`, `--settings-field-date-width` | see `metrics.css` | the Settings list's foot, nested rows, scheme tiles, accent swatches, the About icon, time and date fields |
| `--settings-nav-width`, `--settings-strip-h`, `--settings-pane-inset`, `--settings-control-h`, `--settings-group-gap`, `--settings-row-min-h`, `--settings-field-width` … | 190px, 36px, 20px, 28px, 24px, 48px, 180px | the Settings window's measures (all in `metrics.css`) |
| `--settings-bg`, `--settings-nav-bg`, `--settings-group-fill`, `--settings-current`, `--settings-current-text` | `--panel-bg`, `--window-bg`, `--fill-subtle`, `--accent`, `--text-on-accent` | its surfaces, as aliases of palette tokens an app can point elsewhere |
| `--palette-width`, `--palette-top`, `--palette-radius` | 640px, 110px, 16px | the palette's panel and its distance from the window's top |
| `--palette-input-h`, `--palette-input-fs`, `--palette-row-h`, `--palette-footer-h`, `--palette-highlight`, `--palette-highlight-text`, `--palette-highlight-muted` | 56px, 17px, 36px, 38px, `--fill-hover`, `--text`, `--text-muted` | its field, rows, footer, the highlighted row and its text (title; details, notes and key caps) |

Motion tokens (`--motion-fast`, `--motion-base`, `--motion-slow`, `--motion-highlight`, `--motion-pulse`,
`--motion-spin`, `--motion-delay`, `--ease-out`, `--ease-in-out`) and the keyframes `rise-in`, `fade-in`,
`spin` come from `ui/src/styles/motion.css`.

**Scroll boxes.** Scrollbars are macOS's own overlay bars in every app: nothing draws a thumb or a track and
nothing reserves a gutter (the catalog's `overlay-scrollbars`). What Burrow defines is the box. Every element
that scrolls carries `.scroller` (both directions, its bars above its own content), with `.scroller--x` for
sideways only and `.scroller--bare` for a strip that shows no bar at all (a tab bar). No other selector sets
`overflow: auto` or `scroll`. An app's stylesheet test keeps it that way:

```ts
import { scrollRuleProblems } from "@burrow/ui";
for (const [file, css] of stylesheets) expect(scrollRuleProblems(css, file)).toEqual([]);
```

It reports a `::-webkit-scrollbar` rule, `scrollbar-gutter`, `scrollbar-color`, `overflow: overlay`, and
`overflow: auto | scroll` or `scrollbar-width` on any selector outside the `.scroller` family.

**Class names** are BEM: `block`, `block__part`, `block--variant`; state is an attribute (`aria-pressed`,
`data-active`), never a bare class.

## In an app's tests

- `vite.config.ts` → `test.server.deps.inline: ["@burrow/ui"]`.
- Reset the package's window state between tests, beside the app's own store reset:
  `closeMenu(); resetToasts(); resetConfirm(); resetPrompt(); resetOverlays(); resetFocusFallback();
  resetPageCommands();`.
- Render the hosts the test needs (`<MenuHost />`, `<Toasts />`, `<ConfirmHost />`, `<PromptHost />`) in the harness, as the
- The setup file calls `installDomStubs()` once and `resetWindowState()` after each test, beside the app's
  own store reset (both from the test door below).
- Render the hosts the test needs (`<MenuHost />`, `<Toasts />`, `<ConfirmHost />`) in the harness, as the
  window root does.

### The test door (`@burrow/ui/testing`)

Imports Vitest (an optional peer dependency) and Node's `fs`, so only test files import it; the main door never does.

```ts
const events = createEventHub<EventPayloads>();
export const createApiMock = () => mockApi<Api>({ ...defaults, listen: events.listen });
// in a test
api.getSettings.mockResolvedValue(settings({ appearance: "dark" }));
events.emit("settings_changed", settings());
```

| Export | Does |
|---|---|
| `mockApi(defaults)` | The app's `api` with every function wrapped in `vi.fn` around its default, so a test overrides one (`mockResolvedValue`) or reads its calls. `defaults` is typed as the whole `Api`, so a command added without a default does not compile. `MockedApi<A>` is its type |
| `createEventHub<Payloads>()` | Rust's events for tests: `listen(event, handler)` as Tauri's, or `on(event)` for an API with one `onSomething(handler)` per event, both resolving to the unlisten; `emit(event, payload)` calls the current handlers inside `act`; `listening(event)` counts them |
| `resetWindowState()` | Forgets all window state the package keeps: the open menu, toasts, confirm questions, prompts, overlays, page commands (scopes, overrides, error handler), the focus fallback, the usage recorder, the time locale, the Settings search field. A repository check keeps every module with module state reached by it |
| `installDomStubs()` | What jsdom lacks: `ResizeObserver`, `matchMedia` (never matching), `scrollIntoView`, a clipboard whose `writeText` resolves, and a Mac's `navigator.platform` (`Mod` is ⌘); a stub the environment has stays |
| `withMenus(ui)`, `popUpButton(name, options?)`, `popUpValue(name, options?)`, `popUpOptions(name, options?)`, `choosePopUp(name, choice, options?)` | Drives a `PopUpButton` as the owner does, by its accessible name: the choice it shows (`""` for its placeholder), its menu's choices in order (opened and closed again), picking one. `withMenus` renders the `MenuHost` beside a page that has no `WindowRoot`; `options` (`PopUpOptions`) take the test's `userEvent.setup()` as `user` (`PopUpUser`) and a part of the page as `inside`. Needs `@testing-library/react` and `@testing-library/user-event` |
| `readSources(dir, { extensions?, skip? })` | The files under `dir` as `{ path, text }` (`SourceFile`), sorted, read from disk (Vitest blanks CSS modules); `.css`, `.ts`, `.tsx` by default |
| `colorLiteralProblems(files)`, `colorLiterals(path, text)` | `path: literal, …` for each file holding a color: a hex (in TS only inside a string) or an `rgb()`/`hsl()` call; pass the files without the palettes |
| `paletteProblems(palettes, required?)`, `customProperties(css)` | A palette that defines other properties than the first, and a token of `required` (`PALETTE_TOKENS` and every accent hue by default) one lacks |
| `scrollRuleProblemsIn(files)` | `scrollRuleProblems` over every stylesheet among `files` |
| `tauriImportOffenders(files, allowed)`, `importSpecifiers(source)` | The files outside `allowed(path)` that import `@tauri-apps/api` or a Tauri plugin |
| `paletteColors(css, overrides?)` | A palette's tokens resolved to colors for a contrast audit, as a function `(fg, bg) => ratio` with `.color(token, bg?)`: hex, `rgb()`/`rgba()`, `var()`, `oklch()`, `oklch(from X L calc(c * P) h)`, `color-mix()` in srgb (with `transparent`) and in oklch; `overrides` replace tokens (a `data-accent` rule); anything else throws. `PaletteColors` is its type |
| `rgbToOklch(rgb)`, `oklchToRgb(oklch)`, `mixOklch(a, b, shareB)` | OKLCH conversion (`Oklch` is `[L, C, hue]`), clamped to sRGB on the way back, and `color-mix(in oklch, …)` along the shorter hue arc |

An app's style checks then read:

```ts
const files = readSources(resolve("src"), { skip: (path) => /\.test\.|\.gen\.ts$/.test(path) });
const palettes = files.filter(({ path }) => path.includes("/palettes/"));
expect(colorLiteralProblems(files.filter((file) => !palettes.includes(file)))).toEqual([]);
expect(paletteProblems(palettes)).toEqual([]);
expect(scrollRuleProblemsIn(files)).toEqual([]);
expect(tauriImportOffenders(files, (path) => path.endsWith("/src/api/index.ts"))).toEqual([]);
const ratio = paletteColors(palettes[0].text);
expect(ratio("--text-secondary", "--panel-bg")).toBeGreaterThanOrEqual(4.5);
```
