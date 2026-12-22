import { useState } from "react";

/** A size inside its limits, in whole px; a `max` below `min` counts as `min`. */
export const clampPaneSize = (px: number, min: number, max: number) => Math.round(Math.min(Math.max(px, min), Math.max(min, max)));

export interface PaneSizeOptions {
  /** The size the app has stored for the pane, if any. */
  stored: number | null | undefined;
  /** The size without a stored one, and the one a double-click on the splitter puts back. */
  fallback: number;
  min: number;
  /** The most the pane may take now; an app passes what its window leaves. */
  max: number;
  /** Stores the size when a drag ends, a key steps it or it is reset. */
  onStore: (px: number) => void;
}

export interface PaneSize {
  /** The pane's size now: the dragged one while dragging, else the stored one, inside the limits. */
  size: number;
  min: number;
  max: number;
  onResize: (px: number) => void;
  onCommit: (px: number) => void;
  onReset: () => void;
}

/** A pane's size for a `Splitter`: live while dragging, handed to the app's store on release. Spread the
 *  result into the splitter and size the pane with `size`. */
export function usePaneSize({ stored, fallback, min, max, onStore }: PaneSizeOptions): PaneSize {
  const [live, setLive] = useState<number | null>(null);
  const commit = (px: number) => {
    setLive(null);
    onStore(clampPaneSize(px, min, max));
  };
  return {
    // A stored size from a hand-edited file may be anything.
    size: clampPaneSize(live ?? (Number.isFinite(stored) ? (stored as number) : fallback), min, max),
    min,
    max,
    onResize: setLive,
    onCommit: commit,
    onReset: () => commit(fallback),
  };
}
