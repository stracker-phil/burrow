import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { returnFocus } from "../overlay/focusFallback";
import { isTopOverlay, useOverlay } from "../overlay/overlays";

export interface PopoverProps {
  label: string;
  /** The button that opens it: a press on it is left to its own toggle, and focus returns to it. */
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  className?: string;
  style?: CSSProperties;
  /** The area the popover stays inside, as a selector for an ancestor (a content panel); the window without it. */
  boundary?: string;
  children: ReactNode;
}

/** The room a popover keeps from the edge of the area it opens in. */
const EDGE = 8;

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

const isRecording = (target: EventTarget | null) => target instanceof Element && target.closest("[data-recording]") !== null;

/** A panel under its button. Escape and a press outside close it; focus moves in and goes back to the button
 *  when it closes. A popover that would reach past its boundary opens toward the other side of its button
 *  instead, before it is drawn. While a menu or another popover is open above it, those close first. */
export function Popover({ label, anchor, onClose, className, style, boundary, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay("popover", ref);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const [opener] = useState(() => anchor.current);

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const box = panel.getBoundingClientRect();
    const area = boundary ? panel.parentElement?.closest(boundary) : null;
    const bounds = area?.getBoundingClientRect() ?? { left: 0, right: window.innerWidth };
    // The opening animation scales it a little; its layout width tells where its far edge lands.
    const left = Math.min(box.left, box.right - panel.offsetWidth);
    const right = Math.max(box.right, box.left + panel.offsetWidth);
    if (left < bounds.left + EDGE) Object.assign(panel.style, { left: "0", right: "auto", transformOrigin: "top left" });
    else if (right > bounds.right - EDGE) Object.assign(panel.style, { left: "auto", right: "0", transformOrigin: "top right" });
  }, [boundary]);

  useEffect(() => {
    const panel = ref.current;
    panel?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => {
      const active = document.activeElement;
      const focusLost = !active || active === document.body || !!panel?.contains(active);
      if (focusLost) returnFocus(opener);
    };
  }, [opener]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || isRecording(e.target) || !isTopOverlay(ref.current)) return;
      e.stopPropagation();
      onCloseRef.current();
    };
    const onPress = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!isTopOverlay(ref.current) || ref.current?.contains(target) || anchor.current?.contains(target)) return;
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onPress, true);
    };
  }, [anchor]);

  return (
    <div ref={ref} className={className ? `popover ${className}` : "popover"} style={style} role="dialog" aria-label={label}>
      {children}
    </div>
  );
}
