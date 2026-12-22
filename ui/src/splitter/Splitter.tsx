import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { DataAttributes } from "../attributes";
import { clampPaneSize } from "./usePaneSize";
import { classNames } from "../classNames";

/** How far one arrow key press moves the edge. */
const KEY_STEP = 16;

const ARROW_KEYS = { x: ["ArrowLeft", "ArrowRight"], y: ["ArrowUp", "ArrowDown"] };

export interface SplitterProps {
  /** `x` resizes a width (the edge is a vertical line), `y` a height. */
  axis: "x" | "y";
  /** The pane it sizes lies after the edge (right of it or below), so dragging toward the pane shrinks it. */
  paneAfter?: boolean;
  /** The pane's size now, in px. */
  size: number;
  min: number;
  max: number;
  /** While dragging: the size under the pointer, inside the limits. */
  onResize: (px: number) => void;
  /** The size a drag ended on, or an arrow key's step. */
  onCommit: (px: number) => void;
  /** A double-click: back to the default size. */
  onReset?: () => void;
  /** Its accessible name, e.g. "Sidebar width". */
  label: string;
  className?: string;
  attributes?: DataAttributes;
}

/** The edge between two panes: dragging it resizes one of them inside `min` and `max`, the arrow keys do the
 *  same in steps (a held arrow commits once, when let go), Home and End go to the limits, a double-click
 *  resets. The size is the app's (`usePaneSize`). */
export function Splitter({ axis, paneAfter = false, size, min, max, onResize, onCommit, onReset, label, className, attributes }: SplitterProps) {
  const sign = paneAfter ? -1 : 1;
  const drag = useRef<{ origin: number; size: number; last: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const held = useRef<number | null>(null);
  const along = (e: PointerEvent) => (axis === "x" ? e.clientX : e.clientY);

  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    // The pointer stays the edge's while it is down, over other panes and outside the window too.
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { origin: along(e), size, last: size, moved: false };
    setDragging(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    // The button came up where no pointerup reached the edge (the window lost the pointer mid-drag).
    if (e.buttons === 0) return end();
    current.last = clampPaneSize(current.size + sign * (along(e) - current.origin), min, max);
    current.moved = true;
    onResize(current.last);
  };
  const end = () => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    setDragging(false);
    // A drag back to where it began commits too, so a live size the app holds is let go; a plain press does not.
    if (current.moved) onCommit(current.last);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      return onCommit(e.key === "Home" ? min : max);
    }
    const direction = ARROW_KEYS[axis].indexOf(e.key);
    if (direction < 0) return;
    e.preventDefault();
    const next = clampPaneSize(size + sign * (direction === 0 ? -KEY_STEP : KEY_STEP), min, max);
    // A held arrow resizes live and stores once, when it is let go.
    if (!e.repeat) return onCommit(next);
    held.current = next;
    onResize(next);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const last = held.current;
    if (last === null || !ARROW_KEYS[axis].includes(e.key)) return;
    held.current = null;
    onCommit(last);
  };

  return (
    <div
      {...attributes}
      className={classNames("splitter", `splitter--${axis}`, className)}
      role="separator"
      tabIndex={0}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      aria-valuenow={size}
      aria-valuemin={min}
      aria-valuemax={max}
      data-dragging={dragging || undefined}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
    />
  );
}
