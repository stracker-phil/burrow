import { useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { DataAttributes } from "../attributes";
import { classNames } from "../classNames";
import { place } from "../menu/placement";
import { useDismiss } from "../overlay/useDismiss";

export interface PopoverProps {
  label: string;
  /** The button that opens it: a press on it is left to its own toggle, and focus returns to it. Without one,
   *  focus returns to what had it when the popover opened. */
  anchor?: RefObject<HTMLElement | null>;
  /** A point in the window to open at (a click, a date in a grid), instead of under the anchor's positioned
   *  wrapper; it stays inside the window. Where it does not fit below the point, it opens above the anchor (or
   *  above the point without one). It is placed again when its size changes. */
  at?: { left: number; top: number };
  onClose: () => void;
  className?: string;
  style?: CSSProperties;
  /** The area the popover stays inside, as a selector for an ancestor (a content panel); the window without it. */
  boundary?: string;
  /** Fading out after it closed (`usePresence`): it takes no keys or presses and the focus has gone back. */
  leaving?: boolean;
  attributes?: DataAttributes;
  children: ReactNode;
}

/** The room a popover keeps from the edge of the area it opens in. */
const EDGE = 8;
/** The room between a popover opened above and its anchor, as `.popover` keeps below its button. */
const GAP = 3;

/** The top of a popover opened at a point: below it when it fits; else above the anchor (or the point) when that
 *  fits; else clamped into the window. */
function placeAt(atTop: number, height: number, anchorTop: number | undefined): { top: number; opensAbove: boolean } {
  const bottom = window.innerHeight - EDGE;
  const fitsBelow = atTop + height <= bottom;
  const above = (anchorTop ?? atTop) - height - GAP;
  const fitsAbove = above >= EDGE && above + height <= bottom;
  if (!fitsBelow && fitsAbove) return { top: above, opensAbove: true };
  return { top: Math.max(EDGE, Math.min(atTop, bottom - height)), opensAbove: false };
}

/** A panel under its button, or at a point. Escape and a press outside close it; focus moves in and goes back to the button
 *  when it closes. A popover that would reach past its boundary opens toward the other side of its button
 *  instead, before it is drawn, and above its button where it does not fit below; it is placed again when its
 *  size or the window's changes. While a menu or another popover is open above it, those close first. */
export function Popover({ label, anchor, at, onClose, className, style, boundary, leaving = false, attributes, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, {
    kind: "popover",
    opener: anchor?.current ?? undefined,
    leaving,
    focusIn: true,
    escape: onClose,
    // A press on the anchor is left to its own toggle.
    outside: (event) => !(event.target instanceof Node && anchor?.current?.contains(event.target)) && onClose(),
  });

  const atLeft = at?.left;
  const atTop = at?.top;
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const placeAtPoint = (left: number, pointTop: number) => {
      const clampedLeft = Math.max(EDGE, Math.min(left, window.innerWidth - panel.offsetWidth - EDGE));
      const { top, opensAbove } = placeAt(pointTop, panel.offsetHeight, anchor?.current?.getBoundingClientRect().top);
      Object.assign(panel.style, { left: `${clampedLeft}px`, top: `${top}px`, transformOrigin: opensAbove ? "bottom left" : "top left" });
    };
    // The app's own placement (its className or style), from which every new placement starts.
    const own = { left: panel.style.left, right: panel.style.right, top: panel.style.top, bottom: panel.style.bottom };
    const placeUnderAnchor = () => {
      Object.assign(panel.style, { ...own, transformOrigin: "" });
      const box = panel.getBoundingClientRect();
      const area = boundary ? panel.parentElement?.closest(boundary) : null;
      const bounds = area?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth };
      // The opening animation scales it a little; its layout width tells where its far edge lands.
      const left = Math.min(box.left, box.right - panel.offsetWidth);
      const right = Math.max(box.right, box.left + panel.offsetWidth);
      let side = "center";
      if (left < bounds.left + EDGE) {
        Object.assign(panel.style, { left: "0", right: "auto" });
        side = "left";
      } else if (right > bounds.right - EDGE) {
        Object.assign(panel.style, { left: "auto", right: "0" });
        side = "right";
      }
      // Where `place` puts a menu under the same button decides whether it opens upward.
      const wrapper = (panel.offsetParent ?? panel.parentElement)?.getBoundingClientRect();
      const size = { width: panel.offsetWidth, height: panel.offsetHeight };
      const opensAbove = !!wrapper && place({ below: wrapper }, size, { width: window.innerWidth, height: window.innerHeight }).top < wrapper.top;
      if (opensAbove) Object.assign(panel.style, { top: "auto", bottom: "calc(100% + calc(3 * var(--px)))" });
      if (opensAbove || side !== "center") panel.style.transformOrigin = `${opensAbove ? "bottom" : "top"} ${side}`;
    };
    const placeNow = () => (atLeft !== undefined && atTop !== undefined ? placeAtPoint(atLeft, atTop) : placeUnderAnchor());
    placeNow();
    // Content that loads later (such as images) or a resized window can push it past the edge: it moves again.
    window.addEventListener("resize", placeNow);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(placeNow);
    observer?.observe(panel);
    return () => {
      window.removeEventListener("resize", placeNow);
      observer?.disconnect();
      // The next run starts from the app's own placement again, not from this one's.
      Object.assign(panel.style, { ...own, transformOrigin: "" });
    };
  }, [boundary, atLeft, atTop, anchor]);

  return (
    <div
      {...attributes}
      ref={ref}
      className={classNames("popover", at && "popover--at", className)}
      style={style}
      role="dialog"
      aria-label={label}
      data-leaving={leaving || undefined}
      inert={leaving}
    >
      {children}
    </div>
  );
}
