import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { rowsKey, type PaletteRow, type PaletteRunEvent } from "./rows";

interface Options {
  /** Every row shown, in order. */
  rows: PaletteRow[];
  query: string;
  loading: boolean;
  onRun: (row: PaletteRow, event: PaletteRunEvent) => void;
  runsModifiedReturn: boolean;
  /** The app's own keys, asked first; `preventDefault` keeps the key from the palette. */
  onKeyDown?: (event: KeyboardEvent<HTMLElement>, active: PaletteRow | null) => void;
}

interface Picked {
  id: string;
  /** The rows it was picked among; with other rows it no longer counts. */
  among: string;
}

/** The highlight of a palette and the keys that move and run it. Return pressed while the rows for the query
 *  still load is kept and runs the highlighted row once they are there, never a row of the query before. */
export function usePaletteKeys({ rows, query, loading, onRun, runsModifiedReturn, onKeyDown }: Options) {
  const enabled = rows.filter((row) => !row.disabled);
  const shown = rowsKey(rows);
  const [picked, setPicked] = useState<Picked | null>(null);
  const stillPicked = picked?.among === shown ? enabled.find((row) => row.id === picked.id) : undefined;
  const active = stillPicked ?? enabled[0] ?? null;

  const keptReturn = useRef<KeyboardEvent<HTMLElement> | null>(null);
  const keptForQuery = useRef(query);
  // No dependencies: it runs the row of the render in which the loading ended.
  useEffect(() => {
    if (keptForQuery.current !== query) {
      keptForQuery.current = query;
      keptReturn.current = null;
    }
    const kept = keptReturn.current;
    if (loading || !kept) return;
    keptReturn.current = null;
    if (active) onRun(active, kept);
  });

  const highlight = (row: PaletteRow) => {
    if (!row.disabled && row.id !== active?.id) setPicked({ id: row.id, among: shown });
  };

  const step = (by: 1 | -1) => {
    if (!active) return;
    const next = (enabled.indexOf(active) + by + enabled.length) % enabled.length;
    highlight(enabled[next]);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // WebKit reports the key press that ends a composition with `isComposing` false and key code 229.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    onKeyDown?.(event, active);
    if (event.defaultPrevented) return;
    switch (event.key) {
      case "ArrowDown":
        step(1);
        break;
      case "ArrowUp":
        step(-1);
        break;
      case "Tab":
        // The focus stays in the field; it would otherwise leave for the page behind the palette.
        break;
      case "Enter":
        if (!runsModifiedReturn && (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)) return;
        if (event.repeat) break;
        if (loading) keptReturn.current = event;
        else if (active) onRun(active, event);
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  return { active, highlight, handleKeyDown };
}
