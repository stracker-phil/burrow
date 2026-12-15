/** How far `scroller` must scroll on one axis to show the span `[start, end]` of its box `[low, high]`: an item
 *  wider than the box shows its start. */
function overflow(start: number, end: number, low: number, high: number): number {
  if (start < low) return start - low;
  if (end > high) return Math.min(end - high, start - low);
  return 0;
}

/** Scrolls `scroller`, and nothing around it, just far enough to show `element` on both axes (a tab in a tab bar,
 *  a row in one of several lists). At once, without a glide, so it also lands in a window in the background. */
export function revealIn(scroller: HTMLElement, element: HTMLElement): void {
  const box = scroller.getBoundingClientRect();
  const item = element.getBoundingClientRect();
  const left = overflow(item.left, item.right, box.left, box.right);
  const top = overflow(item.top, item.bottom, box.top, box.bottom);
  if (left) scroller.scrollLeft += left;
  if (top) scroller.scrollTop += top;
}
