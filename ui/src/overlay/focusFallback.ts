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

/** Puts the focus back on `opener`, or asks the window's fallback when it is no longer on the page or was
 *  the body, which is what "nothing focused" reads as. */
export function returnFocus(opener: HTMLElement | null, options?: FocusOptions) {
  if (opener?.isConnected && opener !== opener.ownerDocument.body) opener.focus(options);
  else fallback?.();
}
