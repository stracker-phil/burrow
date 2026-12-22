let fallback: (() => void) | null = null;

/** Sets where the keys go when an overlay closes and what opened it is gone (a deleted row's button): the
 *  app focuses its main list, say. Once per window; null takes it away. */
export function setFocusFallback(focus: (() => void) | null) {
  fallback = focus;
}

/** Forgets the fallback; for an app's test setup. */
export function resetFocusFallback() {
  fallback = null;
}

/** What opened an overlay, then what opened the overlay that one was in, and so on: a sheet that replaced
 *  another sheet returns the focus to the first sheet's opener once that sheet's button is gone. */
export type Openers = readonly HTMLElement[];

/** The overlays' elements, each with its openers; kept after it closed for a sheet opened from its button. */
const openersOf = new WeakMap<Element, Openers>();

/** Remembers the openers of an overlay drawn as `element`. */
export function rememberOpeners(element: Element, openers: Openers) {
  openersOf.set(element, openers);
}

/** The openers of an overlay opened from `opener`: it first, then the openers of the overlay it lies in. */
export function openersFrom(opener: Element | null): Openers {
  if (!(opener instanceof HTMLElement) || opener === opener.ownerDocument.body) return [];
  for (let at: Element | null = opener.parentElement; at; at = at.parentElement) {
    const outer = openersOf.get(at);
    if (outer) return [opener, ...outer];
  }
  return [opener];
}

/** Puts the focus back on the first opener still on the page, or asks the window's fallback when none is or
 *  that one does not take it (a button the action disabled). */
export function returnFocus(openers: Openers, options?: FocusOptions) {
  const opener = openers.find((element) => element.isConnected);
  opener?.focus(options);
  if (!opener || opener.ownerDocument.activeElement !== opener) fallback?.();
}

/** `returnFocus`, unless the focus has already moved on outside `overlay` (an action that focused its own
 *  target): for an overlay that closes or starts to fade out. */
export function returnFocusIfLost(openers: Openers, overlay: HTMLElement | null | undefined, options?: FocusOptions) {
  const active = document.activeElement;
  if (!active || active === document.body || !!overlay?.contains(active)) returnFocus(openers, options);
}
