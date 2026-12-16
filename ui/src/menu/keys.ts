import type { MenuEntry, MenuItem } from "./menuState";

export const isItem = (entry: MenuEntry): entry is MenuItem => entry !== "separator" && !("caption" in entry);
export const isDisabled = (item: MenuItem) => item.disabled === true || item.enabled === false;
export const isEnabled = (entry: MenuEntry | undefined): entry is MenuItem => !!entry && isItem(entry) && !isDisabled(entry);
const textOf = (entry: MenuEntry | undefined) => (entry && isItem(entry) ? entry.text : "");

/** The enabled row `by` steps from `active`, wrapping; from none, the first (↓) or the last (↑). */
export function nextEnabled(enabled: number[], active: number, by: 1 | -1): number {
  if (enabled.length === 0) return active;
  const at = enabled.indexOf(active);
  const next = at === -1 ? (by === 1 ? 0 : enabled.length - 1) : (at + by + enabled.length) % enabled.length;
  return enabled[next];
}

/** The next enabled row after `active` whose text starts with `letter`, ignoring case; undefined without one. */
export function rowStartingWith(entries: MenuEntry[], enabled: number[], active: number, letter: string): number | undefined {
  const from = enabled.indexOf(active);
  const order = [...enabled.slice(from + 1), ...enabled.slice(0, from + 1)];
  const needle = letter.toLowerCase();
  return order.find((index) => textOf(entries[index]).toLowerCase().startsWith(needle));
}

/** The rows whose text contains `query` (ignoring case). A caption stays while one of its rows does; a separator
 *  stays only between rows that do, so a row after it never joins the caption above. */
export function narrowed(entries: MenuEntry[], query: string): MenuEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return entries;
  const kept: MenuEntry[] = [];
  let caption: MenuEntry | null = null;
  let separated = false;
  for (const entry of entries) {
    if (entry === "separator") {
      caption = null;
      separated = kept.length > 0;
      continue;
    }
    if ("caption" in entry) {
      caption = entry;
      continue;
    }
    if (!entry.text.toLowerCase().includes(needle)) continue;
    if (separated) kept.push("separator");
    if (caption) kept.push(caption);
    caption = null;
    separated = false;
    kept.push(entry);
  }
  return kept;
}

/** The row a menu starts on: a button's menu on its checked row, else its first; -1 for none. */
export function startRow(entries: MenuEntry[]): number {
  const checked = entries.findIndex((entry) => isEnabled(entry) && entry.checked === true);
  return checked >= 0 ? checked : entries.findIndex(isEnabled);
}
