import { useSyncExternalStore } from "react";
import { chordLabel } from "../keys/chord";
import { listPageCommands, shownBindingOf, subscribeCommands, type PageCommand } from "./registry";

/** Every registered command, for a Shortcuts page or a palette; the component renders again when commands
 *  come or go or the user's keys change. */
export const usePageCommands = (): readonly PageCommand[] => useSyncExternalStore(subscribeCommands, listPageCommands);

/** `Toggle Sidebar (⌃⌘S)`: a control's tooltip text with the key its command has now, a page command's or one
 *  `setMenuKeys` gave; the text alone while the command has none. Read when called; `TooltipHost` does the
 *  same for a `data-command` element. */
export function withKey(text: string, commandId: string): string {
  const key = chordLabel(shownBindingOf(commandId));
  return key ? `${text} (${key})` : text;
}

/** The key of a command as a tooltip or key cap shows it (`⇧⌘K`), empty for none; follows the user's keys and
 *  `setMenuKeys`. */
export const useBindingLabel = (id: string): string => useSyncExternalStore(subscribeCommands, () => chordLabel(shownBindingOf(id)));

/** The binding a command shows now, as `useBindingLabel` reads it (the owner's key, a menu key included), in the
 *  stored form for `KeyCaps`; null for none. */
export const useBinding = (id: string): string | null => useSyncExternalStore(subscribeCommands, () => shownBindingOf(id));
