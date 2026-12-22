import { useMemo, useState, type KeyboardEvent } from "react";

export interface FieldListKeysOptions<R> {
  /** Every row shown, in order. */
  rows: readonly R[];
  idOf: (row: R) => string;
  /** Shown, but skipped by the keys and never highlighted. */
  isDisabled?: (row: R) => boolean;
  /** The highlighted row's id, for a view that holds it itself (with `onHighlight`). Without it the hook holds
   *  the highlight, and it starts over when other rows show. */
  active?: string | null;
  /** The highlight moved, by a key or `highlight`. */
  onHighlight?: (row: R | null) => void;
  /** ↩ in the field, once per press, with the highlighted row (null for none) and the event for its modifiers. */
  onEnter?: (row: R | null, event: KeyboardEvent<HTMLElement>) => void;
  /** ↓ on the last row goes to the first and ↑ on the first to the last (default true). */
  wrap?: boolean;
  /** No highlight is a place of its own before the first row, where the list starts: the field's own text, as
   *  in an address bar. */
  allowNone?: boolean;
  /** How many rows PageUp and PageDown move (default 8). */
  pageSize?: number;
}

export interface FieldListKeys<R> {
  /** The highlighted row: the one picked while it shows and is enabled, else the first enabled row (none with
   *  `allowNone`). */
  active: R | null;
  /** Highlights a row (the pointer moved over it); a disabled row is ignored. */
  highlight: (row: R | null) => void;
  /** For the field's `onKeyDown`; true when it took the key. */
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** Goes up with every move by a key: an effect on it scrolls the highlighted row into view, which a
   *  highlight under the pointer must not. */
  keyMoves: number;
}

interface Picked {
  id: string | null;
  /** The rows it was picked among; with other rows it no longer counts. */
  among: string;
}

const DEFAULT_PAGE = 8;

/**
 * The highlight of a list whose keys come from a text field that keeps the focus (a panel view, a palette):
 * ↑↓ move it, wrapping, PageUp/PageDown by a page, Home/End to the ends, skipping disabled rows; ↩ runs
 * `onEnter`. Keys with ⌘, ⌃ or ⌥, keys already handled and keys that end an IME composition are left alone.
 */
export function useFieldListKeys<R>({
  rows,
  idOf,
  isDisabled,
  active: held,
  onHighlight,
  onEnter,
  wrap = true,
  allowNone = false,
  pageSize = DEFAULT_PAGE,
}: FieldListKeysOptions<R>): FieldListKeys<R> {
  const { enabled, shown } = useMemo(
    () => ({ enabled: isDisabled ? rows.filter((row) => !isDisabled(row)) : rows, shown: rows.map(idOf).join("\n") }),
    [rows, idOf, isDisabled],
  );
  const [picked, setPicked] = useState<Picked | null>(null);
  const [keyMoves, setKeyMoves] = useState(0);
  const controlled = held !== undefined;
  const wanted = controlled ? held : picked?.among === shown ? picked.id : undefined;
  const fallback = allowNone ? null : (enabled[0] ?? null);
  const found = wanted == null ? undefined : enabled.find((row) => idOf(row) === wanted);
  const active = found ?? (wanted === null && allowNone ? null : fallback);

  const highlight = (row: R | null) => {
    if (row === active || (row !== null && isDisabled?.(row)) || (row === null && !allowNone)) return;
    if (!controlled) setPicked({ id: row === null ? null : idOf(row), among: shown });
    onHighlight?.(row);
  };

  /** The places a key moves through: the enabled rows, after "none" with `allowNone`. */
  const places: (R | null)[] = allowNone ? [null, ...enabled] : [...enabled];
  const moveTo = (place: number) => {
    highlight(places[place] ?? null);
    setKeyMoves((moves) => moves + 1);
  };
  const by = (step: number, wraps: boolean) => {
    const count = places.length;
    const at = Math.max(0, places.indexOf(active));
    moveTo(wraps ? (((at + step) % count) + count) % count : Math.max(0, Math.min(count - 1, at + step)));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): boolean => {
    const native = event.nativeEvent;
    // WebKit reports the key press that ends a composition with `isComposing` false and key code 229.
    if (event.defaultPrevented || native.isComposing || native.keyCode === 229) return false;
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === "Enter") {
      if (!onEnter) return false;
      event.preventDefault();
      if (!event.repeat) onEnter(active, event);
      return true;
    }
    const firstRow = allowNone ? 1 : 0;
    const moves = enabled.length > 0;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        if (moves) by(event.key === "ArrowDown" ? 1 : -1, wrap);
        break;
      case "PageDown":
      case "PageUp":
        if (!moves) return false;
        by(event.key === "PageDown" ? pageSize : -pageSize, false);
        break;
      case "Home":
      case "End":
        if (!moves) return false;
        moveTo(event.key === "Home" ? firstRow : places.length - 1);
        break;
      default:
        return false;
    }
    event.preventDefault();
    return true;
  };

  return { active, highlight, onKeyDown, keyMoves };
}
