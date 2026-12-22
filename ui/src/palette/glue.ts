import { chordLabel } from "../keys/chord";
import type { SettingsPage } from "../settings/pages";
import type { PaletteRow } from "./rows";

/** A character typed first that narrows the palette to one kind of row; the footer may offer it as a button. */
export interface PalettePrefix<M extends string = string> {
  char: string;
  mode: M;
  label: string;
  placeholder: string;
}

/** The prefix the text starts with, if any, and the trimmed query after it. */
export function parsePrefix<P extends { char: string }>(text: string, prefixes: readonly P[]): { prefix: P | null; query: string } {
  const prefix = prefixes.find((candidate) => text.startsWith(candidate.char)) ?? null;
  return { prefix, query: (prefix ? text.slice(prefix.char.length) : text).trim() };
}

/** A palette row that opens a Settings page; `page` is what the app opens. */
export interface SettingsPaletteRow extends PaletteRow {
  page: string;
}

export interface SettingsPaletteRowsOptions {
  /** Put before each page's title. */
  title?: string;
  /** Pages whose rows are not searched; the Shortcuts page's rows are the commands the palette lists itself. */
  skipRowsOf?: readonly string[];
}

/** One palette row per Settings page, `Settings: Appearance`, found by its keywords and its rows' titles too
 *  ("token" finds Connection): the detail holds them. */
export function settingsPaletteRows(pages: readonly SettingsPage[], { title = "Settings", skipRowsOf = ["shortcuts"] }: SettingsPaletteRowsOptions = {}): SettingsPaletteRow[] {
  return pages.map((page) => {
    const rows = skipRowsOf.includes(page.id) ? [] : (page.rows ?? []).filter((row) => row.title !== page.title);
    const detail = [...(page.keywords ?? []), ...rows.map((row) => row.title)].join(", ");
    return { id: `settings:${page.id}`, page: page.id, title: `${title}: ${page.title}`, ...(detail ? { detail } : {}) };
  });
}

/** A command of the menus, as `burrow_tauri::menu::MenuCommand` crosses IPC (`Plan::commands()`). */
export interface MenuCommand {
  /** The title of the bar's menu that holds the item. */
  menu: string;
  label: string;
  command: string;
  /** The key the command has now, in the stored form (`Mod+Shift+K`). */
  key: string | null;
  enabled: boolean;
  /** A check item's state; absent for an item that is no checkbox. */
  checked?: boolean;
}

/** A palette row that runs a menu command; `command` is what the app runs. */
export interface MenuPaletteRow extends PaletteRow {
  command: string;
  menu: string;
}

export interface MenuPaletteRowsOptions {
  /** Commands with no row (the item that opens the palette). */
  leaveOut?: readonly string[];
  /** Which commands get a row; the enabled ones without it. */
  keep?: (command: MenuCommand) => boolean;
}

/** One palette row per menu command, in menu order: the label as the title, its menu as the detail, the key as
 *  key caps, a check item's state as an option. */
export function menuPaletteRows(commands: readonly MenuCommand[], { leaveOut = [], keep = (command) => command.enabled }: MenuPaletteRowsOptions = {}): MenuPaletteRow[] {
  return commands
    .filter((command) => !leaveOut.includes(command.command) && keep(command))
    .map((command) => {
      const keys = chordLabel(command.key);
      return {
        id: command.command,
        command: command.command,
        menu: command.menu,
        title: command.label,
        detail: command.menu,
        ...(keys ? { keys } : {}),
        ...(command.checked !== undefined ? { checked: command.checked } : {}),
      };
    });
}
