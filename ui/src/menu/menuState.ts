import { useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import type { DataAttributes } from "../attributes";

/** A row of a menu: runs `run` when chosen, or opens `items` as a submenu. */
export interface MenuItem {
  text: string;
  /** A second, smaller line under the text. */
  detail?: string;
  /** The row's tooltip. */
  title?: string;
  /** Greys the row out; it can't be chosen and the keys skip it. */
  disabled?: boolean;
  /** @deprecated Use `disabled`; `enabled: false` still greys the row out. */
  enabled?: boolean;
  /** Makes the row a choice; true shows the check. */
  checked?: boolean;
  /** With `checked`: an on/off switch rather than one choice of a group. */
  toggle?: boolean;
  /** Before the text: a line icon or a tile. */
  icon?: ReactNode;
  /** At the right: a short hint, part of the row's name. */
  hint?: string;
  /** At the right: the row's key as a stored binding (`Mod+Backspace`), drawn as `⌘⌫` and announced as the row's
   *  key shortcut, not as part of its name. */
  keys?: string;
  /** A destructive action, in red. */
  danger?: boolean;
  /** How many levels the row's icon and text are moved in, for a tree shown as a flat menu. */
  indent?: number;
  attributes?: DataAttributes;
  run?: () => void;
  items?: MenuEntry[];
}

/** A row, a separator line, or a caption that starts a group of rows. */
export type MenuEntry = MenuItem | "separator" | { caption: string };

/** Where a menu opens: at a point (a right-click) or under an element (a button, which also gets the focus back). */
export type MenuAt = { x: number; y: number } | HTMLElement;

export interface MenuOptions {
  /** A search field's placeholder: the menu opens with the field focused and narrows its rows as you type. */
  search?: string;
  /** The rows in the monospace font, for a menu of code-like names (tables, columns, paths). */
  mono?: boolean;
}

export interface OpenMenu {
  /** Tells menus apart, so a new one starts fresh. */
  id: number;
  entries: MenuEntry[];
  at: MenuAt;
  /** Its accessible name; the host's default without one. */
  label: string | undefined;
  /** Where the focus goes back to when it closes. */
  opener: HTMLElement | null;
  search?: string;
  mono?: boolean;
}

let menu: OpenMenu | null = null;
let opened = 0;
const listeners = new Set<() => void>();

function set(next: OpenMenu | null) {
  menu = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Shows a menu at a point or under an element (through the window's `MenuHost`), replacing an open one;
 *  opening it again on the same element closes it. `label` is its accessible name. */
export function openMenu(entries: MenuEntry[], at: MenuAt, label?: string, options: MenuOptions = {}) {
  if (at instanceof HTMLElement && menu?.at === at) return set(null);
  const focused = document.activeElement;
  const opener = at instanceof HTMLElement ? at : focused instanceof HTMLElement && focused !== document.body ? focused : null;
  opened += 1;
  set({ id: opened, entries, at, label, opener, search: options.search, mono: options.mono });
}

/** A right-click's menu, at the mouse; the WebView's own menu stays shut. */
export function openContextMenu(e: MouseEvent, entries: MenuEntry[], label?: string) {
  e.preventDefault();
  e.stopPropagation();
  openMenu(entries, { x: e.clientX, y: e.clientY }, label);
}

export function closeMenu() {
  if (menu) set(null);
}

export const isMenuOpen = (): boolean => menu !== null;

/** The open menu, or null; for an app's debug hooks, which can run its rows. */
export const shownMenu = (): OpenMenu | null => menu;

/** The open menu, for `MenuHost`. */
export const useOpenMenu = (): OpenMenu | null => useSyncExternalStore(subscribe, shownMenu);

/** True while `element`'s menu is open, for its `aria-expanded`. */
export function useMenuOpenOn(element: HTMLElement | null): boolean {
  return useSyncExternalStore(subscribe, () => element !== null && menu?.at === element);
}
