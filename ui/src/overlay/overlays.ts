import { useEffect, useSyncExternalStore, type RefObject } from "react";

/** What an overlay is to the page under it: a sheet takes the whole window, a popover (menus too) sits on a
 *  part of it and takes its keys, a float (tooltip, toast) only shows above it. */
export type OverlayKind = "sheet" | "popover" | "float";

export interface Overlay {
  kind: OverlayKind;
  /** The box the overlay draws. */
  element: HTMLElement | null;
}

let open: readonly Overlay[] = [];
const listeners = new Set<() => void>();

function set(next: readonly Overlay[]) {
  open = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The overlays showing now, oldest first. */
export const openOverlays = (): readonly Overlay[] => open;

/** The overlays showing now, oldest first; the component renders again when one opens or closes. An app with
 *  a native layer under the page (a PDF view) cuts them out of it. */
export const useOverlays = (): readonly Overlay[] => useSyncExternalStore(subscribe, openOverlays);

/** Registers an overlay while `active`. Every overlay of `@burrow/ui` does; an app's own overlays join so
 *  Escape and outside presses reach only the topmost one. */
export function useOverlay(kind: OverlayKind, ref?: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    if (!active) return;
    const overlay: Overlay = { kind, element: ref?.current ?? null };
    set([...open, overlay]);
    return () => set(open.filter((other) => other !== overlay));
  }, [kind, ref, active]);
}

/** Sheets and popovers take keys; floats never do. */
const takesKeys = (overlay: Overlay) => overlay.kind !== "float";

/** Whether `element` is the topmost overlay that takes keys (or none is open), so its Escape handler and its
 *  outside-press handler may act. */
export function isTopOverlay(element: HTMLElement | null): boolean {
  const top = open.filter(takesKeys).at(-1);
  return top === undefined || top.element === element;
}

/** Whether any sheet or popover shows: page shortcuts stay off while one does. */
export const overlayTakesKeys = (): boolean => open.some(takesKeys);

/** Forgets every overlay; for an app's test setup. */
export function resetOverlays() {
  set([]);
}
