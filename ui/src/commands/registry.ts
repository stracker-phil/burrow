import { formatBinding, parseBinding } from "../keys/chord";
import type { MenuShortcut } from "../settings/menuShortcuts";
import { clearScopes, getPageScope, scopesOverlap } from "./scopes";

/** Something the page does on a key or when a menu item sends its id (`page:<id>`); app-level actions stay
 *  commands of the app's bus. */
export interface PageCommand {
  id: string;
  /** Its name on a Shortcuts page or in a palette, in the app's language. */
  title: string;
  /** The view, panel or window it applies in (`registerPageScope`); without one it applies in the whole window. */
  scope?: string;
  /** The key it has until the user chooses another, as a stored binding (`Mod+Shift+K`). */
  defaultBinding?: string;
  /** Whether it can run now; while false its key passes on and a menu item's request does nothing. */
  when?: () => boolean;
  /** Whether its menu item shows a check now. */
  checked?: () => boolean;
  /** Keeps running while its key is held (zoom, stepping); others run once per press. */
  repeatable?: boolean;
  /** Also runs while a sheet, popover or menu is open (zoom, undo, closing the overlay it opened). */
  aboveOverlays?: boolean;
  /** Stands in for the command with this id: it has no key of its own, takes that command's key and answers
   *  it only while that command is not enabled. It is no holder of the key and has no row on a Shortcuts page. */
  fallbackFor?: string;
  /** Its ⌘ or ⌃ key stays with a focused text field (⌘⌫ deletes text there). */
  skipInText?: boolean;
  /** Ids of commands that never apply at the same time as this one, though their scopes overlap (two Escapes:
   *  closing a preview over going back from the view under it), so they may share a key. Declaring it on
   *  either side is enough. */
  exclusiveWith?: readonly string[];
  run: () => void | Promise<void>;
}

/** The user's own keys by command id: a binding, or null for "no key". A command that is not listed keeps
 *  its default. */
export type BindingOverrides = Readonly<Record<string, string | null>>;

/** Every registration of an id, oldest first; the newest answers, and removing it uncovers the one below. */
const stacks = new Map<string, PageCommand[]>();
let overrides: BindingOverrides = {};
let menuKeys: BindingOverrides = {};
let listed: readonly PageCommand[] = [];
/** Each listed command's key in stored form, worked out once per change instead of on every keydown. */
let keys = new Map<string, string | null>();
const listeners = new Set<() => void>();

const current = (id: string): PageCommand | undefined => stacks.get(id)?.at(-1);

function changed() {
  listed = [...stacks.values()].map((stack) => stack[stack.length - 1]);
  keys = new Map(listed.map((command) => [command.id, bindingOf(command.id)]));
  for (const listener of listeners) listener();
}

export function subscribeCommands(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Adds commands to the window's registry and returns the function that takes them out again, so a component
 *  can offer commands while it is mounted. A command with a known id covers the earlier one until it is taken
 *  out, then the earlier one answers again; an unknown scope throws. */
export function registerPageCommands(list: readonly PageCommand[]): () => void {
  for (const command of list) {
    if (command.scope !== undefined && !getPageScope(command.scope)) {
      throw new Error(`Command "${command.id}" has unknown scope "${command.scope}"`);
    }
  }
  for (const command of list) stacks.set(command.id, [...(stacks.get(command.id) ?? []), command]);
  changed();
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    for (const command of list) {
      const rest = (stacks.get(command.id) ?? []).filter((entry) => entry !== command);
      if (rest.length > 0) stacks.set(command.id, rest);
      else stacks.delete(command.id);
    }
    changed();
  };
}

/** Every registered command in the order of registration, for a Shortcuts page, a palette or a menu's
 *  enabled and checked state. The array is replaced, never changed, when commands or keys change. */
export const listPageCommands = (): readonly PageCommand[] => listed;

/** The command with this id, if one is registered. */
export const getPageCommand = (id: string): PageCommand | undefined => current(id);

/** Takes the user's keys as the app loaded them or was told they changed; replaces the earlier ones. */
export function setBindingOverrides(next: BindingOverrides) {
  overrides = { ...next };
  changed();
}

const stored = (binding: string | null | undefined): string | null => {
  const chord = binding ? parseBinding(binding) : null;
  return chord ? formatBinding(chord) : null;
};

/** The command whose key `id` has: itself, or the one a fallback stands in for (never a chain of fallbacks). */
const keyOwner = (id: string): string => current(id)?.fallbackFor ?? id;

/** The key a command has now, in the stored spelling: the user's override, else its default; null for none.
 *  A fallback has the key of the command it stands in for. `custom` asks the same of overrides that are not
 *  saved yet (a Shortcuts page while editing). */
export function bindingOf(id: string, custom: BindingOverrides = overrides): string | null {
  const owner = keyOwner(id);
  return stored(Object.hasOwn(custom, owner) ? custom[owner] : current(owner)?.defaultBinding);
}

/** `bindingOf` a registered command under the saved overrides, from the cache the registry keeps. */
export const boundKeyOf = (id: string): string | null => (keys.has(id) ? (keys.get(id) ?? null) : bindingOf(id));

/** Takes the keys of commands that live in the native menu (their accelerators, in any spelling), so a
 *  tooltip or key cap can show them like a page command's; replaces the earlier ones. Takes them by command
 *  id, or as the list of menu shortcuts Rust sends (`MenuShortcut[]`). */
export function setMenuKeys(next: BindingOverrides | readonly MenuShortcut[]) {
  menuKeys = isList(next) ? Object.fromEntries(next.map(({ command, key }) => [command, key])) : { ...next };
  changed();
}

const isList = (keys: BindingOverrides | readonly MenuShortcut[]): keys is readonly MenuShortcut[] => Array.isArray(keys);

const menuKeyOf = (id: string): string | null => stored(Object.hasOwn(menuKeys, id) ? menuKeys[id] : null);

/** The key a control shows for `id`: a registered page command's, else the native menu's, under the id or, for
 *  a page command whose key is a menu accelerator, under its `page:<id>` menu item. */
export function shownBindingOf(id: string): string | null {
  if (!stacks.has(keyOwner(id))) return menuKeyOf(id);
  return bindingOf(id) ?? menuKeyOf(`page:${id}`);
}

const exclusive = (a: PageCommand, b: PageCommand) => !!a.exclusiveWith?.includes(b.id) || !!b.exclusiveWith?.includes(a.id);

/** The other commands that have `binding` where the command `id` applies too, so a Shortcuts page can say
 *  whom a new key would be taken from. Commands in scopes that never apply together, or declared
 *  `exclusiveWith` each other, may share a key; a fallback holds none and is asked about none. */
export function bindingHolders(id: string, binding: string, custom: BindingOverrides = overrides): PageCommand[] {
  const command = current(id);
  const wanted = stored(binding);
  if (!command || !wanted || command.fallbackFor !== undefined) return [];
  return listed.filter(
    (other) => other.id !== id && other.fallbackFor === undefined && bindingOf(other.id, custom) === wanted && scopesOverlap(other.scope, command.scope) && !exclusive(command, other),
  );
}

/** `custom` with `id` on `binding` (no key for null) and each command of `from` left without one, as one change
 *  for a Shortcuts page. A key equal to a command's default drops its override, so Reset shows only while a key
 *  differs from the default. */
export function withBinding(custom: BindingOverrides, id: string, binding: string | null, from: readonly string[] = []): BindingOverrides {
  return [...from.map((holder) => [holder, null] as const), [id, binding] as const].reduce(withOne, custom);
}

function withOne(custom: BindingOverrides, [id, binding]: readonly [string, string | null]): BindingOverrides {
  const owner = keyOwner(id);
  const { [owner]: _previous, ...rest } = custom;
  const key = stored(binding);
  return key === bindingOf(owner, {}) ? rest : { ...rest, [owner]: key };
}

export function clearRegistry() {
  stacks.clear();
  overrides = {};
  menuKeys = {};
  clearScopes();
  changed();
}
