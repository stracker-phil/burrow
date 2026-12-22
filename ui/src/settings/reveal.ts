import { createContext, useContext, useEffect, useRef } from "react";

/** The row a Settings page opens at. `request` is a new object for every ask, so asking for the same row
 *  again reveals it again. */
export interface RevealTarget {
  request: object;
  id: string;
  /** Revealed instead while the row itself is not on the page. */
  under?: string;
}

export const RevealContext = createContext<RevealTarget | undefined>(undefined);

/** Opens a Settings page or detail by its address; a `DrillRow` asks through it. */
export const OpenSettingsContext = createContext<(page: string) => void>(() => undefined);

/** Opens a Settings page or detail by its address (`<page id>/<detail id>`), for a row of the app's own that
 *  drills down as a `DrillRow` does. Inside a `SettingsWindow` page only. */
export const useOpenSettings = (): ((page: string) => void) => useContext(OpenSettingsContext);

interface RevealState {
  revealed: boolean;
  /** The `under` element, washed while the row itself has not shown up. */
  fallback?: HTMLElement;
  /** The page was scrolled to the fallback: a row that shows up later is washed where it is. */
  scrolled?: boolean;
}

const reveals = new WeakMap<object, RevealState>();

function wash(element: HTMLElement, scroll: boolean) {
  if (scroll) element.scrollIntoView?.({ block: "start" });
  element.removeAttribute("data-found");
  // Reading the width restarts the wash on an element that still carries it.
  void element.offsetWidth;
  element.setAttribute("data-found", "");
}

/** The ref of a row or group with an `anchor`: it is scrolled to and washed in the accent once per request
 *  that names it, or names it as `under` while the named row is not on the page. A named row that shows up
 *  after its `under` row was revealed is washed without scrolling. */
export function useRevealAnchor<E extends HTMLElement>(anchor: string | undefined) {
  const target = useContext(RevealContext);
  const ref = useRef<E>(null);
  const request = target?.request;
  const id = target?.id;
  const under = target?.under;
  useEffect(() => {
    const element = ref.current;
    if (!anchor || !request || !element) return;
    const state = reveals.get(request) ?? { revealed: false };
    reveals.set(request, state);
    if (state.revealed) return;
    if (anchor === id) {
      state.revealed = true;
      state.fallback?.removeAttribute("data-found");
      wash(element, !state.scrolled);
    } else if (anchor === under && !state.fallback) {
      state.fallback = element;
      // After this render's effects: the row itself may be further down the page and take the wash.
      queueMicrotask(() => {
        if (state.revealed) return;
        state.scrolled = true;
        wash(element, true);
      });
    }
  }, [anchor, request, id, under]);
  return ref;
}
