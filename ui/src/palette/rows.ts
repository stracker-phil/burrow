import type { ReactNode } from "react";

/** One result of a palette, as data: the app builds it from its commands, pages or search hits. */
export interface PaletteRow {
  /** Unique among the rows shown; it tells the palette whether the rows changed. */
  id: string;
  title: string;
  /** A second, muted text: where the row leads, or the menu it is from. */
  detail?: string;
  icon?: ReactNode;
  /** The row's shortcut as `chordLabel` writes it (`⇧⌘K`), shown as key caps. */
  keys?: string;
  /** Makes the row an option that is on or off; an option that is on shows a check mark. */
  checked?: boolean;
  /** Shown, but skipped by the keys and not run. */
  disabled?: boolean;
}

/** A group of palette rows under an optional caption; a section without rows is not shown. */
export interface PaletteSection {
  caption?: string;
  rows: PaletteRow[];
}

const MODIFIERS = "⌃⌥⇧⌘";

/** A shortcut label as its key caps: one per modifier, one for the key (`⇧⌘K` → ⇧, ⌘, K; `⌘Space` → ⌘, Space). */
export function keyCaps(label: string): string[] {
  let key = 0;
  while (key < label.length - 1 && MODIFIERS.includes(label[key])) key += 1;
  return [...label.slice(0, key), label.slice(key)].filter(Boolean);
}

/** What tells one set of shown rows from another: the highlight starts over when it changes. */
export const rowsKey = (rows: PaletteRow[]) => rows.map((row) => row.id).join("\n");
