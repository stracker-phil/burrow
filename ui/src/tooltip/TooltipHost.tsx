/** The window's one tooltip: it takes over every `title`, so macOS's small, slow tooltip never shows. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { withKey } from "../commands/hooks";
import { useOverlay } from "../overlay/overlays";

/** How long the pointer rests before a tooltip shows. */
const SHOW_DELAY_MS = 450;
/** After one tooltip, the next shows at once for this long (moving along a toolbar). */
const WARM_MS = 600;
const GAP = 6;
/** The whole tooltip stays this far inside the window. */
const EDGE = 8;
/** Room a one-line tooltip needs below its control before it goes above instead. */
const ONE_LINE = 28;
/** How far up from the pointer cut-off text is looked for (the text sits in a few wrappers at most). */
const CUT_OFF_DEPTH = 4;

interface Tip {
  text: string;
  rect: DOMRect;
}

/** Marks an `aria-label` the tooltip set from the title, so a new title (another language) replaces it. */
const LABEL_FROM_TITLE = "data-tooltip-label";

const patched = new WeakSet<Element>();

/** React drops a removed `title` prop by `removeAttribute("title")`, which finds nothing once the title moved
 *  (no mutation is reported either): the element's own `removeAttribute` clears what the title became. */
function clearTooltipOnTitleRemoval(element: Element) {
  if (patched.has(element)) return;
  patched.add(element);
  const remove = element.removeAttribute.bind(element);
  element.removeAttribute = (name: string) => {
    remove(name);
    if (name.toLowerCase() !== "title") return;
    remove("data-tooltip");
    if (!element.hasAttribute(LABEL_FROM_TITLE)) return;
    remove("aria-label");
    remove(LABEL_FROM_TITLE);
  };
}

/** Moves an element's `title` to `data-tooltip`; an element named only by its title keeps it as `aria-label`. */
function takeTitle(element: Element) {
  const title = element.getAttribute("title");
  if (!title) return;
  element.removeAttribute("title");
  clearTooltipOnTitleRemoval(element);
  element.setAttribute("data-tooltip", title);
  const namedByApp = element.hasAttribute("aria-label") && !element.hasAttribute(LABEL_FROM_TITLE);
  if (namedByApp || element.textContent?.trim()) return;
  element.setAttribute("aria-label", title);
  element.setAttribute(LABEL_FROM_TITLE, "");
}

/** Text that doesn't fit: cut with an ellipsis, or clamped to fewer lines. An element marked `data-reveals`
 *  shows its whole text itself (it widens on hover), so it gets no tooltip for it. */
function cutOff(element: Element): boolean {
  if (!(element instanceof HTMLElement) || element.hasAttribute("data-reveals")) return false;
  const style = getComputedStyle(element);
  if (style.textOverflow === "ellipsis" && element.scrollWidth > element.clientWidth) return true;
  const clamp = style.getPropertyValue("-webkit-line-clamp");
  return clamp !== "" && clamp !== "none" && element.scrollHeight > element.clientHeight;
}

function cutOffAround(target: Element): Element | null {
  let element: Element | null = target;
  for (let depth = 0; element && depth < CUT_OFF_DEPTH; depth += 1, element = element.parentElement) {
    if (cutOff(element)) return element;
  }
  return null;
}

const titled = (element: Element) => element.closest("[title], [data-tooltip]");

/** The element whose tooltip shows: cut-off text shows itself whole, else the nearest title. */
const owner = (target: EventTarget | null) => (target instanceof Element ? (cutOffAround(target) ?? titled(target)) : null);

function tipText(element: Element): string | null {
  if (cutOff(element)) return element.textContent?.trim() || null;
  takeTitle(element);
  const text = element.getAttribute("data-tooltip");
  // Read when the tooltip shows, so a key the user just changed is the one named.
  const command = element.getAttribute("data-command");
  return text && command ? withKey(text, command) : text;
}

/** Listened to on the document in the capture phase; `scroll` so a page that scrolls by itself takes the tip
 *  away from the place it no longer points at. */
const HIDE_EVENTS = ["pointerdown", "keydown", "focusout", "wheel", "scroll"] as const;

/** One tooltip for the whole window: after a short rest, at once while moving between controls, and on keyboard
 *  focus. Any element with a `title` gets it, and any text cut off with an ellipsis shows in full. A titled
 *  element with `data-command="<page command id>"` ends its tooltip with that command's key: `Find (⌘F)`. */
export function TooltipHost() {
  const [tip, setTip] = useState<Tip | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // Measured before it paints, so it can keep clear of the window's edges.
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (ref.current) setWidth(ref.current.offsetWidth);
  }, [tip]);
  useOverlay("float", ref, tip !== null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: Element | null = null;
    let hiddenAt = 0;
    // Watches the page only while a tip shows: an owner a list refresh removed takes its tip along.
    const removal = new MutationObserver(() => {
      if (current && !current.isConnected) hide();
    });
    const hide = () => {
      clearTimeout(timer);
      removal.disconnect();
      if (current) hiddenAt = Date.now();
      current = null;
      setTip(null);
    };
    const show = (element: Element, delay: number) => {
      const text = tipText(element);
      if (!text) return;
      clearTimeout(timer);
      current = element;
      const reveal = () => {
        if (current !== element || !element.isConnected) return;
        removal.observe(document.body, { childList: true, subtree: true });
        setTip({ text, rect: element.getBoundingClientRect() });
      };
      if (delay === 0) reveal();
      else timer = setTimeout(reveal, delay);
    };
    const warm = () => Date.now() - hiddenAt < WARM_MS;
    // Finding cut-off text reads styles and layout, so it waits until the pointer has rested.
    const onOver = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return hide();
      const withTitle = target.closest("[title]");
      if (withTitle) takeTitle(withTitle);
      if (current?.contains(target) && titled(target) === titled(current)) return;
      const wasShowing = current !== null;
      hide();
      const reveal = () => {
        const element = owner(target);
        if (element && target.isConnected) show(element, 0);
      };
      if (wasShowing || warm()) reveal();
      else timer = setTimeout(reveal, SHOW_DELAY_MS);
    };
    const onFocus = (e: FocusEvent) => {
      const element = owner(e.target);
      if (element && e.target instanceof Element && e.target.matches(":focus-visible")) show(element, SHOW_DELAY_MS);
    };
    document.addEventListener("pointerover", onOver);
    document.addEventListener("focusin", onFocus);
    for (const event of HIDE_EVENTS) document.addEventListener(event, hide, { capture: true, passive: true });
    // The pointer left the window (into the title bar, another app): no `pointerover` follows.
    document.documentElement.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    return () => {
      clearTimeout(timer);
      removal.disconnect();
      document.documentElement.removeEventListener("pointerleave", hide);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("focusin", onFocus);
      for (const event of HIDE_EVENTS) document.removeEventListener(event, hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  if (!tip) return null;
  const below = tip.rect.bottom + GAP + ONE_LINE < window.innerHeight;
  const half = width / 2;
  const left = Math.min(Math.max(tip.rect.left + tip.rect.width / 2, EDGE + half), window.innerWidth - EDGE - half);
  const style = below ? { left, top: tip.rect.bottom + GAP } : { left, bottom: window.innerHeight - tip.rect.top + GAP };
  return (
    <div ref={ref} className={below ? "tooltip" : "tooltip tooltip--above"} role="tooltip" style={style}>
      {tip.text}
    </div>
  );
}
