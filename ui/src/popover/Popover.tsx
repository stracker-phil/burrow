import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { DataAttributes } from "../attributes";
import { returnFocusIfLost } from "../overlay/focusFallback";
import { isTopOverlay, useOverlay } from "../overlay/overlays";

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

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

const isRecording = (target: EventTarget | null) => target instanceof Element && target.closest("[data-recording]") !== null;

/** A panel under its button, or at a point. Escape and a press outside close it; focus moves in and goes back to the button
 *  when it closes. A popover that would reach past its boundary opens toward the other side of its button
 *  instead, before it is drawn. While a menu or another popover is open above it, those close first. */
export function Popover({ label, anchor, at, onClose, className, style, boundary, leaving = false, attributes, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay("popover", ref, !leaving);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const [opener] = useState(() => anchor?.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  const atLeft = at?.left;
  const atTop = at?.top;
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const box = panel.getBoundingClientRect();
    if (atLeft !== undefined && atTop !== undefined) {
      const placeAtPoint = () => {
        const left = Math.max(EDGE, Math.min(atLeft, window.innerWidth - panel.offsetWidth - EDGE));
        const { top, opensAbove } = placeAt(atTop, panel.offsetHeight, anchor?.current?.getBoundingClientRect().top);
        Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, transformOrigin: opensAbove ? "bottom left" : "top left" });
      };
      placeAtPoint();
      // Content that loads later (such as images) can push it past the window: it moves again.
      if (typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(placeAtPoint);
      observer.observe(panel);
      return () => observer.disconnect();
    }
    const area = boundary ? panel.parentElement?.closest(boundary) : null;
    const bounds = area?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth };
    // The opening animation scales it a little; its layout width tells where its far edge lands.
    const left = Math.min(box.left, box.right - panel.offsetWidth);
    const right = Math.max(box.right, box.left + panel.offsetWidth);
    if (left < bounds.left + EDGE) Object.assign(panel.style, { left: "0", right: "auto", transformOrigin: "top left" });
    else if (right > bounds.right - EDGE) Object.assign(panel.style, { left: "auto", right: "0", transformOrigin: "top right" });
  }, [boundary, atLeft, atTop, anchor]);

  useEffect(() => {
    const panel = ref.current;
    panel?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => returnFocusIfLost(opener, panel);
  }, [opener]);

  useEffect(() => {
    if (leaving) returnFocusIfLost(opener, ref.current);
  }, [leaving, opener]);

  useEffect(() => {
    if (leaving) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || isRecording(e.target) || !isTopOverlay(ref.current)) return;
      e.stopPropagation();
      onCloseRef.current();
    };
    const onPress = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!isTopOverlay(ref.current) || ref.current?.contains(target) || anchor?.current?.contains(target)) return;
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onPress, true);
    };
  }, [anchor, leaving]);

  return (
    <div
      {...attributes}
      ref={ref}
      className={["popover", at && "popover--at", className].filter(Boolean).join(" ")}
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
