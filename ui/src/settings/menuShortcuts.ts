import type { ShortcutGroup, ShortcutItem } from "./ShortcutsPage";

/** A menu item whose key the owner can change, as `burrow_tauri::menu::MenuShortcut` crosses IPC. */
export interface MenuShortcut {
  /** The title of the bar's menu that holds the item. */
  menu: string;
  label: string;
  command: string;
  defaultKey: string | null;
  key: string | null;
}

export interface MenuShortcutGroupsOptions {
  /** One group with this title for every menu key, the menu as each row's description, in place of a group
   *  per menu. */
  oneGroup?: { id: string; title: string };
}

/** The Shortcuts page's groups for the menu's keys: one group per menu, in menu order, each row keyed by its
 *  command; or all in one group (`oneGroup`). */
export function menuShortcutGroups(shortcuts: readonly MenuShortcut[], { oneGroup }: MenuShortcutGroupsOptions = {}): ShortcutGroup[] {
  if (oneGroup) {
    const rows = shortcuts.map((shortcut) => ({ ...row(shortcut), description: shortcut.menu }));
    return rows.length > 0 ? [{ ...oneGroup, rows }] : [];
  }
  const groups = new Map<string, { id: string; title: string; rows: ShortcutItem[] }>();
  for (const shortcut of shortcuts) {
    let group = groups.get(shortcut.menu);
    if (!group) {
      group = { id: shortcut.menu, title: shortcut.menu, rows: [] };
      groups.set(shortcut.menu, group);
    }
    group.rows.push(row(shortcut));
  }
  return [...groups.values()];
}

const row = (shortcut: MenuShortcut): ShortcutItem => ({ id: shortcut.command, title: shortcut.label, binding: shortcut.key, defaultBinding: shortcut.defaultKey });
