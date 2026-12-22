import { useEffect, useRef, type KeyboardEvent } from "react";
import { useFieldListKeys } from "../list/useFieldListKeys";
import type { PaletteRow, PaletteRunEvent } from "./rows";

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

const idOf = (row: PaletteRow) => row.id;
const isDisabled = (row: PaletteRow) => !!row.disabled;

/** The highlight of a palette and the keys that move and run it. Return pressed while the rows for the query
 *  still load is kept and runs the highlighted row once they are there, never a row of the query before. */
export function usePaletteKeys({ rows, query, loading, onRun, runsModifiedReturn, onKeyDown }: Options) {
  const list = useFieldListKeys({ rows, idOf, isDisabled });
  const { active, highlight } = list;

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

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // WebKit reports the key press that ends a composition with `isComposing` false and key code 229.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    onKeyDown?.(event, active);
    if (event.defaultPrevented) return;
    if (event.key === "Tab") {
      // The focus stays in the field; it would otherwise leave for the page behind the palette.
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === "Enter") {
      if (!runsModifiedReturn && (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (loading) keptReturn.current = event;
      else if (active) onRun(active, event);
      return;
    }
    if (list.onKeyDown(event)) event.stopPropagation();
  };

  return { active, highlight, handleKeyDown };
}
