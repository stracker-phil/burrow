# Hand checks

What tests and scripts don't see, checked by hand in the running app before the plan's last step. Each line
names what to do and what must hold. A line that holds, or does not apply, is deleted; one that fails
becomes a step. The file goes when it is empty (`.claude/rules/plan.md`).

- [ ] **Both appearance modes:** switch macOS between Light and Dark with each window open; every surface,
  text, icon and focus ring follows, nothing keeps the other mode's color.
- [ ] **Hover and pressed states:** move over and press every changed control; color changes only, nothing
  beside it moves, scrolls or reorders.
- [ ] **Native menus:** each item greys out where its command does not apply and comes back where it does;
  its key shows in macOS order and runs the command; an override the owner set shows instead of the default.
- [ ] **Tray while it ticks:** open the tray or menu-bar menu while a timer or poll updates it; the open menu
  keeps its rows and order, and the update shows once it closes or in place without flicker.
- [ ] **Release-only paths:** in the installed release build, what the debug build skips (launch at login,
  global shortcuts, the Keychain, the release data folder, signing and privacy grants) works once.
- [ ] **Links:** open each `__app__://` link from another app; it shows a window, opens a page or fills a
  form, and writes nothing until the owner confirms.
- [ ] **A covered window:** cover the window with another app's window and bring it back; it shows the
  current state, catches up on what changed while hidden, and its controls turn gray only while it is behind.
