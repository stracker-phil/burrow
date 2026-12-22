import type { BindingOverrides, PageCommand } from "../commands/registry";
import { formatBinding, parseBinding } from "../keys/chord";
import { getPageScope } from "../commands/scopes";
import type { ShortcutGroup } from "./ShortcutsPage";

export interface CommandShortcutGroupsOptions {
  /** The scopes in the order their groups show; the others follow in the order their commands came. The
   *  window-wide commands (no scope) come first unless `undefined` is placed in the list. */
  order?: readonly (string | undefined)[];
  /** A group's title; the scope's `label` by default, `windowTitle` for the window-wide commands. */
  title?: (scope: string | undefined) => string;
  /** The window-wide group's title without `title`; "In every window" by default. */
  windowTitle?: string;
}

/** A binding in its stored form (`Mod+Shift+K`), null for none or one that does not parse. */
function stored(binding: string | null | undefined): string | null {
  const chord = binding ? parseBinding(binding) : null;
  return chord ? formatBinding(chord) : null;
}

/** The Shortcuts page's groups for the page commands: one group per scope with each command's key under the
 *  owner's `overrides` and its default; a command that stands in for another (`fallbackFor`) has no row. The
 *  twin of `menuShortcutGroups`. */
export function commandShortcutGroups(commands: readonly PageCommand[], overrides: BindingOverrides, { order = [], title, windowTitle = "In every window" }: CommandShortcutGroupsOptions = {}): ShortcutGroup[] {
  const listed = commands.filter((command) => command.fallbackFor === undefined);
  const seen = [...new Set(listed.map((command) => command.scope))];
  const firsts = order.includes(undefined) ? order : [undefined, ...order];
  const scopes = [...firsts.filter((scope) => seen.includes(scope)), ...seen.filter((scope) => !firsts.includes(scope))];
  const titleOf = title ?? ((scope: string | undefined) => (scope === undefined ? windowTitle : (getPageScope(scope)?.label ?? scope)));
  return scopes.map((scope) => ({
    id: `commands:${scope ?? ""}`,
    title: titleOf(scope),
    rows: listed
      .filter((command) => command.scope === scope)
      .map(({ id, title, defaultBinding }) => ({
        id,
        title,
        binding: stored(Object.hasOwn(overrides, id) ? overrides[id] : defaultBinding),
        defaultBinding: stored(defaultBinding),
      })),
  }));
}
