import { useEffect, useSyncExternalStore, type RefObject } from "react";

/** What an overlay is to the page under it: a sheet takes the whole window, a popover sits on a part of it and
 *  takes its keys, a menu is a popover that closes as a native menu does, a float (tooltip, toast) only shows
 *  above it. */
export type OverlayKind = "sheet" | "popover" | "menu" | "float";

export interface Overlay {
  kind: OverlayKind;
  /** The box the overlay draws. */
  element: HTMLElement | null;
}

/** How a Burrow overlay answers the window's Escape and presses outside it (`useDismiss`). */
export interface Answers {
  escape?: () => void;
  /** A press outside the overlay's element. */
  outside?: (event: MouseEvent) => void;
}

let open: readonly Overlay[] = [];
const listeners = new Set<() => void>();
const answersOf = new WeakMap<Overlay, RefObject<Answers>>();

function set(next: readonly Overlay[]) {
  open = next;
  listenWhileOpen();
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

/** Registers `kind` while `active`, with the answers of a Burrow overlay. */
export function useRegisteredOverlay(kind: OverlayKind, ref: RefObject<HTMLElement | null> | undefined, active: boolean, answers?: RefObject<Answers>) {
  useEffect(() => {
    if (!active) return;
    const overlay: Overlay = { kind, element: ref?.current ?? null };
    if (answers) answersOf.set(overlay, answers);
    set([...open, overlay]);
    return () => set(open.filter((other) => other !== overlay));
  }, [kind, ref, active, answers]);
}

/** Registers an overlay while `active`. Every overlay of `@burrow/ui` does; an app's own overlays join so
 *  Escape and outside presses reach only the topmost one. */
export function useOverlay(kind: OverlayKind, ref?: RefObject<HTMLElement | null>, active = true) {
  useRegisteredOverlay(kind, ref, active);
}

/** Sheets, popovers and menus take keys; floats never do. */
const takesKeys = (overlay: Overlay) => overlay.kind !== "float";

/** The topmost overlay that takes keys (a sheet, popover or menu), or null: the one Escape and an outside press
 *  belong to. */
export const topOverlay = (): Overlay | null => open.filter(takesKeys).at(-1) ?? null;

/** Whether `element` is the topmost overlay that takes keys (or none is open), so its Escape handler and its
 *  outside-press handler may act. */
export function isTopOverlay(element: HTMLElement | null): boolean {
  const top = topOverlay();
  return top === null || top.element === element;
}

/** Whether any sheet, popover or menu shows: page shortcuts stay off while one does. */
export const overlayTakesKeys = (): boolean => topOverlay() !== null;

/** Forgets every overlay; for an app's test setup. */
export function resetOverlays() {
  set([]);
}

/** Whether `target` lies in a field that records a key combination, which takes Escape as its new key. */
const recording = (target: EventTarget | null) => target instanceof Element && target.closest("[data-recording]") !== null;

// The window's Escape and presses go to the overlay that is on top when the event starts, and to no other:
// once it answered, the overlay below may already have left the registry while the same event goes on.
function onKeyDown(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.isComposing || recording(event.target)) return;
  const top = topOverlay();
  const escape = top && answersOf.get(top)?.current.escape;
  if (!escape) return;
  event.preventDefault();
  // Every later listener of the window, the page's own keys among them, would see an Escape nobody answered.
  event.stopImmediatePropagation();
  escape();
}

function onMouseDown(event: MouseEvent) {
  const top = topOverlay();
  const outside = top && answersOf.get(top)?.current.outside;
  if (!outside || (event.target instanceof Node && top.element?.contains(event.target))) return;
  outside(event);
}

let listening = false;

function listenWhileOpen() {
  const wanted = open.length > 0;
  if (wanted === listening) return;
  listening = wanted;
  if (wanted) {
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("mousedown", onMouseDown, true);
  } else {
    window.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("mousedown", onMouseDown, true);
  }
}
