/** What can take the focus: enabled controls, links, editable content and elements with a tab index. */
const FOCUSABLE = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled):not([type=hidden])",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  '[contenteditable]:not([contenteditable="false"])',
  "[tabindex]",
].join(", ");

/** Whether `element` is drawn. WebKit answers `checkVisibility`; without it (jsdom) only `hidden` and an inline
 *  `display: none` up the tree count, so a test sees what it rendered. */
function isShown(element: HTMLElement): boolean {
  if (typeof element.checkVisibility === "function") return element.checkVisibility({ visibilityProperty: true });
  for (let at: HTMLElement | null = element; at; at = at.parentElement) {
    if (at.hidden || at.style.display === "none") return false;
  }
  return getComputedStyle(element).visibility !== "hidden";
}

/** The elements Tab stops at inside `root`, in document order: focusable, a tab index of 0 or more, drawn and
 *  not inert. */
export function tabStops(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.tabIndex >= 0 && !element.closest("[inert]") && isShown(element));
}
