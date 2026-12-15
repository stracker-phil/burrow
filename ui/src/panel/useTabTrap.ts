import { useEffect, type RefObject } from "react";

const TABBABLE = [
  "input:not([disabled]):not([type=hidden])",
  "textarea:not([disabled])",
  "select:not([disabled])",
  "button:not([disabled])",
  "a[href]",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const isVisible = (element: HTMLElement) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";

function nextStop(at: number, count: number, backwards: boolean): number {
  if (at < 0) return backwards ? count - 1 : 0;
  return (at + (backwards ? -1 : 1) + count) % count;
}

/** Tab and ⇧Tab cycle through what can take the focus inside `root` (the whole page without one) and never
 *  leave it: leaving the web content moves the focus out of the window, and a panel that loses it closes. A
 *  view that uses Tab itself calls `preventDefault()` first. */
export function useTabTrap(root?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      const scope = root?.current ?? document.body;
      const stops = [...scope.querySelectorAll<HTMLElement>(TABBABLE)].filter((element) => element.tabIndex >= 0 && isVisible(element));
      if (stops.length === 0) return;
      const at = stops.indexOf(document.activeElement as HTMLElement);
      stops[nextStop(at, stops.length, event.shiftKey)].focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [root]);
}
