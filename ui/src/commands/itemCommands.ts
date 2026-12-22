import type { MenuItem } from "../menu/menuState";
import { getPageCommand, shownBindingOf, type PageCommand } from "./registry";
import { execute } from "./run";
import { isScopeActive } from "./scopes";

/** An action on one item of the app's (a project, a row, a file). */
export interface ItemCommand<T> extends Omit<PageCommand, "id" | "when" | "checked" | "run"> {
  when?: (item: T) => boolean;
  run: (item: T) => unknown;
}

export interface ItemCommands<T, Id extends string> {
  /** The page commands, each acting on the item `current` returns and disabled while it returns none. */
  pageCommands(current: () => T | null | undefined): PageCommand[];
  /** The command's row in a menu on `item`, such as a right-click on its row. It shows the key only while the
   *  command's scope is active, where the key works. `extra` adds or replaces fields (a label by state, `danger`). */
  menuItem(id: Id, item: T, extra?: Partial<MenuItem>): MenuItem;
}

/** One table of item actions that the page commands (on the current item) and every menu on an item are built
 *  from, so their titles, conditions, keys and runs can't drift apart. */
export function itemCommands<T, Id extends string>(table: Record<Id, ItemCommand<T>>): ItemCommands<T, Id> {
  const entries = Object.entries(table) as [Id, ItemCommand<T>][];
  const applies = (command: ItemCommand<T>, item: T) => command.when?.(item) !== false;

  return {
    pageCommands: (current) =>
      entries.map(([id, command]) => ({
        ...command,
        id,
        when: () => {
          const item = current();
          return item != null && applies(command, item);
        },
        run: () => {
          const item = current();
          return item == null ? undefined : (command.run(item) as void | Promise<void>);
        },
      })),

    menuItem: (id, item, extra = {}) => {
      const command = table[id];
      const registered = getPageCommand(id);
      const keys = !registered || isScopeActive(registered.scope) ? shownBindingOf(id) : null;
      return {
        text: command.title,
        disabled: !applies(command, item),
        keys: keys ?? undefined,
        run: () =>
          execute({
            id,
            title: command.title,
            run: () => command.run(item) as void | Promise<void>,
          }),
        ...extra,
      };
    },
  };
}
