import { useEffect, type RefObject } from "react";
import { tabStops } from "../focusable";
import { openOverlays } from "../overlay/overlays";

function nextStop(at: number, count: number, backwards: boolean): number {
  if (at < 0) return backwards ? count - 1 : 0;
  return (at + (backwards ? -1 : 1) + count) % count;
}

/** Whether Tab belongs to the trap around `scope`: the newest open sheet takes it, wherever the focus is (a
 *  popover over it included); with none open, the page's trap does. */
function holdsTab(scope: HTMLElement): boolean {
  const sheet = openOverlays().filter((overlay) => overlay.kind === "sheet").at(-1);
  if (sheet) return sheet.element === scope;
  return !scope.matches("[aria-modal='true']");
}

/** Tab and ⇧Tab cycle through what can take the focus inside `root` (the whole page without one) and never
 *  leave it: leaving the web content moves the focus out of the window, and a panel that loses it closes. While
 *  a sheet is open, its own trap answers instead, so the focus never leaves the sheet. A view that uses Tab
 *  itself calls `preventDefault()` first. */
export function useTabTrap(root?: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      // A root that is not on the page traps nothing.
      const scope = root ? root.current : document.body;
      if (!scope || !holdsTab(scope)) return;
      event.preventDefault();
      const stops = tabStops(scope);
      if (stops.length === 0) return;
      const at = stops.indexOf(document.activeElement as HTMLElement);
      stops[nextStop(at, stops.length, event.shiftKey)].focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [root]);
}
