import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

export type MotionToken = "--motion-fast" | "--motion-base" | "--motion-slow" | "--motion-highlight";

/** A motion token's duration in ms, as the stylesheet sets it (0 under reduced motion, or without styles). */
export function motionMs(token: MotionToken): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const ms = Number.parseFloat(value);
  if (!Number.isFinite(ms)) return 0;
  return value.endsWith("ms") ? ms : ms * 1000;
}

/** The stylesheet's `--ease-out` curve. */
function easeOut(): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--ease-out").trim() || "ease-out";
}

export type Presence = "open" | "leaving";

/** Keeps something mounted while it fades out: `mounted` stays true for the exit time after `shown` turns
 *  false, with `state` "leaving" so CSS can play the exit. Showing it again during the exit cancels it. */
export function usePresence(shown: boolean, token: MotionToken = "--motion-base"): { mounted: boolean; state: Presence } {
  const [leaving, setLeaving] = useState(false);
  const [wasShown, setWasShown] = useState(shown);
  if (shown !== wasShown) {
    setWasShown(shown);
    setLeaving(!shown && motionMs(token) > 0);
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(false), motionMs(token));
    return () => clearTimeout(timer);
  }, [leaving, token]);
  return { mounted: shown || leaving, state: shown ? "open" : "leaving" };
}

/** `usePresence` for something shown while a value is set (an open question, a menu): the last value stays
 *  while it fades out, null once it is gone. */
export function usePresentValue<T>(value: T | null | undefined, token: MotionToken = "--motion-base"): { value: T | null; leaving: boolean } {
  // A ref, not state: a value with a new identity on every render would set state on every render.
  const last = useRef<T | null>(value ?? null);
  if (value != null) last.current = value;
  const { mounted, state } = usePresence(value != null, token);
  if (!mounted) return { value: null, leaving: false };
  return { value: value ?? last.current, leaving: state === "leaving" };
}

/** Where a row of controls had each control, and how wide it was then. */
interface Places {
  width: number;
  lefts: WeakMap<Element, number>;
}

/** The children of `row` glide to a new place instead of jumping, and a new child fades in (ux.md → Stable
 *  controls). Only while the row keeps its width: when the window resizes, they follow at once. When `scope`
 *  changes (another page) the row shows its new state at once, also without its controls' CSS transitions. */
export function useGlide(row: RefObject<HTMLElement | null>, scope?: unknown) {
  const before = useRef<Places | null>(null);
  const shownScope = useRef(scope);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const switched = shownScope.current !== scope;
    shownScope.current = scope;
    if (switched) instantly(element);
    const now: Places = { width: element.clientWidth, lefts: new WeakMap() };
    const previous = before.current;
    const ms = motionMs("--motion-slow");
    const animates = !switched && previous !== null && previous.width === now.width && ms > 0;
    const easing = easeOut();
    for (const child of element.children) {
      if (!(child instanceof HTMLElement)) continue;
      const left = child.offsetLeft;
      now.lefts.set(child, left);
      if (!animates || typeof child.animate !== "function") continue;
      const was = previous.lefts.get(child);
      if (was === undefined) child.animate([{ opacity: 0, transform: "scale(0.92)" }, { opacity: 1, transform: "none" }], { duration: ms, easing });
      else if (was !== left) child.animate([{ transform: `translateX(${was - left}px)` }, { transform: "none" }], { duration: ms, easing });
    }
    before.current = now;
  });
}

/** The children of `row` glide to their new height when `state` changes (columns reaching their board's
 *  height during a drag, and back), instead of jumping. The heights before the change are read while
 *  rendering the change, before it reaches the page, so a glide that is still running continues from where it is. */
export function useHeightGlide(row: RefObject<HTMLElement | null>, state: unknown) {
  const shown = useRef(state);
  const before = useRef<Map<Element, number> | null>(null);
  // Its own glides only: a flash or a fade on the same child is not its to stop.
  const glides = useRef(new WeakMap<Element, Animation>());
  if (shown.current !== state) {
    shown.current = state;
    before.current = heightsOf(row.current);
  }
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    const element = row.current;
    const ms = motionMs("--motion-slow");
    if (!was || !element || ms === 0) return;
    const easing = easeOut();
    for (const child of element.children) {
      if (!(child instanceof HTMLElement) || typeof child.animate !== "function") continue;
      glides.current.get(child)?.cancel();
      glides.current.delete(child);
      const from = was.get(child);
      const to = child.getBoundingClientRect().height;
      if (from === undefined || from === to) continue;
      const glide = child.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: ms, easing });
      if (glide) glides.current.set(child, glide);
    }
  });
}

function heightsOf(element: HTMLElement | null): Map<Element, number> {
  const heights = new Map<Element, number>();
  for (const child of element?.children ?? []) heights.set(child, child.getBoundingClientRect().height);
  return heights;
}

/** Turns off `element`'s transitions until the frame with its new state is drawn. */
function instantly(element: HTMLElement) {
  element.setAttribute("data-motion-off", "");
  requestAnimationFrame(() => requestAnimationFrame(() => element.removeAttribute("data-motion-off")));
}

/** How long a flashed row keeps its highlight where no stylesheet sets `--motion-highlight`. */
const FLASH_MS = 1200;

/** True for a moment after `value` changes while mounted, never on mount: a row flashes when what it shows
 *  changed (`data-flash={flashing || undefined}`). */
export function useFlash(value: string): boolean {
  const previous = useRef(value);
  const [flashing, setFlashing] = useState(false);
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    setFlashing(true);
    // As long as `[data-flash]` fades: the app's `--motion-highlight`.
    const timer = setTimeout(() => setFlashing(false), motionMs("--motion-highlight") || FLASH_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return flashing;
}

export interface ListGlideOptions {
  /** The edge the list grows from: a stack fixed to the bottom measures rows by their bottom edge, so a row that
   *  grows upward stays put. */
  anchor?: "top" | "bottom";
  /** Also glide when rows join or leave (the rows that stay move); without it, a search that hides or adds rows
   *  shows the result at once. */
  whenRowsChange?: boolean;
  /** What places the rows (their keys in order, or the array they are drawn from), compared with `Object.is`:
   *  with it the rows are measured only when it changes, read just before the change reaches the page; without
   *  it on every render of the host, which costs a layout pass per render in a long list. */
  rows?: unknown;
}

/** How far a running animation moves `row` down right now (0 without one). */
function shiftOf(row: HTMLElement): number {
  const transform = getComputedStyle(row).transform;
  const values = /^matrix(3d)?\((.*)\)$/.exec(transform);
  if (!values) return 0;
  const numbers = values[2].split(",").map(Number);
  // The vertical move is `f` of a 2D matrix and `m42` of a 3D one.
  const shift = values[1] ? numbers[13] : numbers[5];
  return Number.isFinite(shift) ? shift : 0;
}

interface MeasuredRow {
  row: HTMLElement;
  key: string;
  /** How far a running glide shows it moved from its place. */
  shift: number;
  /** Its place in the list's content, without the shift. */
  top: number;
}

function measureRows(list: HTMLElement, glides: WeakMap<HTMLElement, Animation>, anchor: "top" | "bottom"): MeasuredRow[] {
  const edge = (box: DOMRect) => (anchor === "top" ? box.top : box.bottom);
  // Content coordinates: a list that is itself the scroller must not read a scroll as every row moving.
  const origin = edge(list.getBoundingClientRect()) - list.scrollTop;
  return [...list.querySelectorAll<HTMLElement>("[data-glide]")].map((row) => {
    const shift = glides.get(row)?.playState === "running" ? shiftOf(row) : 0;
    return { row, key: row.dataset.glide ?? "", shift, top: edge(row.getBoundingClientRect()) - shift - origin };
  });
}

/** Rows inside `list` marked `data-glide="<key>"` glide to a new place, also into another section, instead of
 *  jumping; by default only while the same keys show. A row that moves again mid-glide glides on from where it
 *  is on screen; one that stays finishes its glide. */
export function useListGlide(list: RefObject<HTMLElement | null>, { anchor = "top", whenRowsChange = false, rows }: ListGlideOptions = {}) {
  const before = useRef<Map<string, number> | null>(null);
  const glides = useRef(new WeakMap<HTMLElement, Animation>());
  const watched = rows !== undefined;
  const shownRows = useRef(rows);
  const due = useRef(true);
  if (watched && !Object.is(shownRows.current, rows)) {
    shownRows.current = rows;
    due.current = true;
    // While rendering the change the page still shows the rows where they were.
    if (list.current) before.current = placesOf(measureRows(list.current, glides.current, anchor));
  }
  useLayoutEffect(() => {
    const element = list.current;
    if (!element || (watched && !due.current)) return;
    due.current = false;
    const measured = measureRows(element, glides.current, anchor);
    const now = placesOf(measured);
    const previous = before.current;
    before.current = now;
    const sameKeys = previous !== null && previous.size === now.size && [...now.keys()].every((key) => previous.has(key));
    if (!previous || !(sameKeys || whenRowsChange)) return;
    const ms = motionMs("--motion-slow");
    if (ms === 0) return;
    const easing = easeOut();
    for (const { row, key, shift, top } of measured) {
      const was = previous.get(key);
      if (was === undefined || was === top || typeof row.animate !== "function") continue;
      glides.current.get(row)?.cancel();
      const from = was + shift - top;
      glides.current.set(row, row.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], { duration: ms, easing }));
    }
  });
}

const placesOf = (rows: MeasuredRow[]) => new Map(rows.map(({ key, top }) => [key, top]));
