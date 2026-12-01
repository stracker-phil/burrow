import { useSyncExternalStore } from "react";
import { chordLabel } from "../keys/chord";
import { bindingOf, listPageCommands, subscribeCommands, type PageCommand } from "./registry";

/** Every registered command, for a Shortcuts page or a palette; the component renders again when commands
 *  come or go or the user's keys change. */
export const usePageCommands = (): readonly PageCommand[] => useSyncExternalStore(subscribeCommands, listPageCommands);

/** The key of a command as a tooltip or key cap shows it (`⇧⌘K`), empty for none; follows the user's keys. */
export const useBindingLabel = (id: string): string => useSyncExternalStore(subscribeCommands, () => chordLabel(bindingOf(id)));
