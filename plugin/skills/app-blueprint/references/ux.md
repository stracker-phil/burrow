# Family design language

The parts of `docs/ux.md` every app shares. A new app's `docs/ux.md` starts from this page plus its own
window layout. The full, current versions with every token and CSS rule are in Taskboard's `docs/ux.md`
(sections named below) and `src/styles/`; copy from there.

## Principles
- Calm, light and native: it looks like the Mac apps beside it (`native-look`). The window opens at
  once; nothing animates for show.
- Fully keyboard-usable: every action is a command with a menu item, a palette entry and a rebindable
  shortcut (`keyboard-first`).
- One word for each thing, in every label, menu item, palette title, toast and the docs; accessible names
  follow the visible labels.
- Demo data in every picture.
- Stable controls (below).
- All configuration lives in Settings.

## Stable controls
- A click never changes what is under the cursor; a toggle toggles back; only closing an overlay or
  navigating away may replace what was clicked.
- Lists don't re-sort while in use; a removed or ticked row keeps its place (grayed) until the page is left
  or the pointer leaves.
- Controls keep their size: state shows by color and outline, never an added icon or text; buttons that
  only sometimes apply keep their slot, invisible.
- Hovering never moves anything: hover changes color only, never layout, scroll position or order.
- Nothing jumps, things move: fade in, glide (`useGlide`, `useListGlide`), animate height
  (`useHeightGlide`). `useListGlide` measures rows relative to the list's scroll position, so scrolling or a
  re-render of a scrolled list glides no row. A window resize may move things at once.
- Folding into "…" follows the window width only.
- Push buttons show no hover, as in macOS: a bezeled `.btn` changes on press only; quiet and icon buttons
  tint on hover. The default action is the only filled button; a destructive one is red text on the plain
  bezel, also in a sheet, whose buttons are regular push buttons (Burrow's `.btn`, `.btn--primary`,
  `.btn--danger`).
- Stable in time too: a view of one entity is keyed by it, so a draft, a scroll position or an open editor
  never shows under another entity; results of the previous search stay while the next load, and Return or
  a button waits for the new ones; an error leaves with the thing it was about; a selection leaves with its
  rows; a "first open item" is pinned once it is shown.
- One action, one run: a double click, a held key or the same action from button, key and palette sends a
  write once.
- Before finishing a UI change: click every new or changed control twice and run `scripts/dev/e2e.sh`.

## Text and controls never wrap
Buttons, tabs, chips, column headers and table cells stay on one line; long text truncates with an ellipsis
(which shows its full text in a tooltip). When space runs out the flexible element shrinks, never a button.
Only descriptions, bodies and empty-state text wrap.

## Type and metrics
- System font (SF Pro), SF Mono only for machine text, no bundled fonts, tabular figures for numbers.
- Baseline scale 13 (controls, body) / 11 (meta) / 15 (section) / 17+ (titles); an app with a mockup may
  use a 14px body. Text size Small/Medium/Large with ⌘= / ⌘- / ⌘0 where reading matters.
- Every size in Burrow's shared stylesheets is a multiple of `--px` (`1px` by default; hairlines and focus
  rings stay px), so an app whose chrome scales with its text size sets `--px` once (`calc(1rem / 14)` for a 14px root; the divisor is the app's base size).
- 8px grid, 20px margins. Radii: 6 (chips, row hover, menu rows), 7 (pills, small buttons), 8 (sidebar rows,
  toolbar buttons), 10–12 (groups, panels, popovers), 16 (palette), 50% (dots, avatars).
- Unified toolbar ~50–52px with 22–30px controls; traffic lights native inside the sidebar's top strip
  (`trafficLightPosition`); every empty strip drags the window.

## Tokens
Every palette defines Burrow's token contract (`PALETTE_TOKENS` in `@burrow/ui`; Burrow `docs/ui.md` →
Styles: Text, Surfaces, Controls, Lines, Accent, Shadows, Type) and the app's own tokens (messages, data hues,
Settings chrome), the same set in every palette of a kind (`color-palettes`). The text contrast checks: 4.5:1
body, 3:1 meta and large text. Every palette defines `--app-hue`, the app's signature hue, and tints the sidebar and the Settings page
list toward it (`app-identity`, `apps.md` → Signature hues). An app using the scheme-per-mode option (`appearance`) also has sidebar tokens
and opacity levels (`--o2` 68%, `--o3` 52%; see Daybook `docs/ux.md` → Surfaces, Opacity levels).

## Motion
`--motion-fast` 120ms (hover, press), `--motion-base` 150ms (fades, chevrons, toggles, popover exit),
`--motion-slow` 200ms (expand/collapse, popover entry), `--ease-out`, `--ease-in-out`; no literal durations
elsewhere; `prefers-reduced-motion` makes movement instant and fades short. Popovers rise in and fade out
(`usePresence`, inert while leaving). A view switch is instant. Expand/collapse: height animates
(`useHeightGlide`), rows fade, what's below glides; rows that depend on a switch dim instead of
disappearing, so nothing jumps.

## Scrollbars
None are styled; every scroll box has `.scroller` (`isolation: isolate`) and starts below its title row;
menus and modals portal to `<body>` (`overlay-scrollbars`). No other selector sets `overflow: auto` or
`scroll`: a sideways strip adds `.scroller--x`, one that shows no bar (a tab bar) `.scroller--bare`. Burrow's
`scrollRuleProblems` checks an app's stylesheets for it.

## Menus (`menus-in-the-page`)
`--radius-lg`, `--border`, `--shadow-popover`, 6px padding; rows `--menu-row-h`, `--radius-sm`, `--fs-body`
text; optional 18px icon, hint or key (`--text-muted`), check or ›; the highlighted row filled with
`--menu-highlight` (the accent), as in a macOS menu; disabled `--text-muted`, destructive `--danger-text`; caps caption; hairline between groups. Opens at the mouse or under its button, flips, then
shifts inside the window. Closes on Esc, outside press, scroll, blur, resize or a choice; focus returns; a
second press on the button closes. Keys: ↑↓ wrapping, Home/End, ↩/Space, letters jump, →/← submenus;
command keys are off while a menu has focus. A row that runs a command is built from it and shows its key
(`itemCommands`). Long lists get a search field. ARIA `menu`/`menuitem`/
`menuitemradio`/`menuitemcheckbox`.

## Tooltips (`tooltip-host`)
One host per window; `title` becomes `data-tooltip` (icon-only controls keep `aria-label`); 450ms, instant
within 600ms, on focus; below or above, ≤420px, line breaks kept; ends with the current binding
("Only mine (⇧⌘M)").

## Overlays inside a window
Toasts bottom right, self-dismissing (success 2.5s, info 4s, error 8s, with an action 10s), repeats count up
(×3), and the time runs only while the window shows and nobody reads it (pointer over the stack, focus inside, Details open); errors read "Something went wrong" with Details. Sheets (`Modal`) over `--scrim` take Esc first,
trap Tab and return focus; a sheet is modal and closes by its buttons or Esc, never by a stray press on the scrim (only a sheet that just shows something may close on it). Popovers, menus and the palette close on a press outside. Anything that loses the owner's setup asks first in a
`ConfirmSheet` that names what goes and what stays; Cancel and Esc keep it. The content never blanks: it
keeps the previous view until the next is loaded; a skeleton only at launch, after 250ms. Empty states say
why in few words and offer one button per narrowing to clear it. Reverting a remote write says
"Change back to …", not "Undo".

## Command palette (`palette-runs-the-menus`)
⌘K; panel 640px, 16px radius, `--shadow-palette`, 110px from the top, over `--scrim`; input row 56px with a
17px field; prefixes shown as footer buttons; recent searches; rows show the current key and a check for
checked options, the check at the row's end beside its icon; ↑↓ wrap, ↩ runs, Esc closes. "No results"
shows only for a typed query.

## Settings (`settings-window`)
Own window in System Settings layout: page list (`--settings-nav-width`) on `--settings-nav-bg` with drag
strip and search, pages on `--settings-bg`; page title in the strip, an optional one-line intro below it;
groups (13px semibold heading 16px in, inset `--settings-group-fill`, `--settings-group-radius`, 16px side
padding, `--settings-group-gap` apart) of rows (label and description left, control right, hairlines). No
headline repeats the one above it. The current page is filled with `--settings-current` and
`--settings-current-text` (the accent by default; an app without an accent choice sets its own fill). The
search lists matching pages and rows, a row
hit as two lines (the page, then the row's title); a hit opens its page scrolled to the row and washes it in
the accent once. Controls: TextField, NumberField, DraftField with Rust's field error in red below,
Segmented, switches; destructive buttons ask in an alertdialog sheet. With another window in front,
switches, primary buttons and the list turn gray (`data-window-blurred` on `<html>`). Generic pages: Appearance (Mode:
Automatic, Light, Dark; accent swatches with System first; scheme tiles where an app has more schemes),
Shortcuts (rows grouped by where the key works, a filter on top that never reorders, Reset and Remove in
fixed slots; a key another command holds asks "Reassign?" naming who loses it, a key that cannot be used
says why on the row; while a key is recorded the menu bar's keys rest), Status (values only, an icon only for ok, warning and error; a click copies
a value with a toast, and a clipboard icon shows on hover where the tone icon was), About (version, Show Data
Folder, Open Log Folder), Privacy & Data.

## Keys
App actions are Rust commands; page keys live in the page registry, reached from menus as `page:<id>`. Menus
in Mac order; View holds window appearance only; Help holds Open Log Folder and Show Data Folder. Bare keys
never fire in text fields (only ⌘/⌃ combinations and Esc); plain letters stay off menu items; one binding per
command. The owner's key for a command always wins: one a menu item cannot carry is not replaced by the
default, the item shows it after its label (`Copy Value (Y)`). While a palette, sheet or menu is open the window's own keys rest; a held key never repeats an
action that writes; Return that confirms composed text (IME) is not a command; Esc closes the topmost
overlay only.

## Palette checks
`colors.test.ts` keeps literals in palettes and token sets equal; `contrast.test.ts` enforces the contrast
targets; `scripts/dev/screenshot-looks.sh` captures each look for review.
