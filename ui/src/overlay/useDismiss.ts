import { useEffect, useRef, useState, type RefObject } from "react";
import { tabStops } from "../focusable";
import { openersFrom, rememberOpeners, returnFocusIfLost, type Openers } from "./focusFallback";
import { useRegisteredOverlay, type Answers, type OverlayKind } from "./overlays";

export interface DismissOptions extends Answers {
  kind: Exclude<OverlayKind, "float">;
  /** What opened it; the focused element when it first renders without one. */
  opener?: HTMLElement | null;
  /** Fading out after it closed: out of the registry, the focus already back. */
  leaving?: boolean;
  /** False for a part that is no overlay now (a palette that is its own window): it stays out of the registry. */
  overlay?: boolean;
  /** Moves the focus in when it opens, unless a child took it (`autoFocus`): to the first tab stop, else the
   *  overlay itself. Off for an overlay that places the focus itself. */
  focusIn?: boolean;
  /** Where the focus goes back to, besides `returnFocusIfLost`'s rule; off for an overlay without a way back
   *  (a palette that is its own window). */
  returnFocus?: boolean;
  focusOptions?: FocusOptions;
}

/** The part every overlay of `@burrow/ui` shares: it registers while open, answers Escape and presses outside it
 *  only while it is on top (`overlays.ts` dispatches each event once), moves the focus in and gives it back to
 *  its opener when it closes. Returns the openers, for an overlay that hands the focus back itself first. */
export function useDismiss(ref: RefObject<HTMLElement | null>, { kind, opener, leaving = false, overlay = true, focusIn = false, returnFocus = true, focusOptions, escape, outside }: DismissOptions): Openers {
  const answers = useRef<Answers>({});
  const focus = useRef({ focusIn, returnFocus, focusOptions });
  useEffect(() => {
    answers.current = { escape, outside };
    focus.current = { focusIn, returnFocus, focusOptions };
  });
  const [openers] = useState(() => openersFrom(opener === undefined ? document.activeElement : opener));
  useRegisteredOverlay(kind, ref, overlay && !leaving, answers);

  // What had the focus inside when an effect cleanup ran that was no close (StrictMode runs one), so the run
  // after it puts the focus back there instead of on the first stop.
  const heldInside = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const { focusIn, returnFocus, focusOptions } = focus.current;
    rememberOpeners(element, openers);
    const held = heldInside.current;
    heldInside.current = null;
    if (held?.isConnected && element.contains(held)) held.focus(focusOptions);
    else if (focusIn && !element.contains(document.activeElement)) (tabStops(element)[0] ?? element).focus(focusOptions);
    return () => {
      const active = document.activeElement;
      heldInside.current = active instanceof HTMLElement && element.contains(active) ? active : null;
      if (returnFocus) returnFocusIfLost(openers, element, focusOptions);
    };
  }, [ref, openers]);

  useEffect(() => {
    const { returnFocus, focusOptions } = focus.current;
    if (leaving && returnFocus) returnFocusIfLost(openers, ref.current, focusOptions);
  }, [leaving, openers, ref]);

  return openers;
}
