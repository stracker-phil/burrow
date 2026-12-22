import { useEffect, useRef, type RefObject } from "react";
import { isTextInput } from "../keys/dispatch";
import { overlayTakesKeys } from "../overlay/overlays";
import { fold } from "../rank/rank";

/** Letters typed within this time add to the type-to-select prefix. */
const TYPE_AHEAD_MS = 900;

export interface ListKeysOptions<R> {
  /** The list element: type-ahead and ↩ act only while it has the focus. */
  list: RefObject<HTMLElement | null>;
  rows: readonly R[];
  /** The selected row's id, or null. */
  selected: string | null;
  idOf: (row: R) => string;
  /** The text type-ahead matches the start of; case and accents do not count. */
  textOf: (row: R) => string;
  select: (row: R) => void;
  /** ↩ while the list has the focus (open, edit); once per press, a held key does not repeat it. */
  onEnter?: () => void;
  /** Takes ↑↓ while the focus is in none of the window's lists (default true). With two lists in one window,
   *  give the others `false`: each still answers while the focus is inside it. */
  primary?: boolean;
}

type MountedList = Pick<ListKeysOptions<unknown>, "list" | "primary">;

/** The mounted lists, so a key knows which list holds the focus. */
const lists = new Set<RefObject<MountedList>>();

const holds = (list: MountedList, target: EventTarget | null) => target instanceof Node && !!list.list.current?.contains(target);

/** Only the list that holds the focus answers; with the focus in none of them, the primary ones do. */
function answers(list: MountedList, target: EventTarget | null): boolean {
  if (holds(list, target)) return true;
  return list.primary !== false && ![...lists].some(({ current }) => holds(current, target));
}

/** Something else owns the keys: a field, a menu, an open sheet or palette. */
function keysTaken(target: EventTarget | null): boolean {
  if (overlayTakesKeys() || isTextInput(target)) return true;
  return target instanceof Element && !!target.closest('[role="menu"], [role="dialog"], [role="alertdialog"]');
}

/** The first row from `from` on, wrapping, whose text starts with `prefix`. */
function rowStartingWith<R>(rows: readonly R[], textOf: (row: R) => string, prefix: string, from: number): R | null {
  const wanted = fold(prefix);
  for (let step = 0; step < rows.length; step++) {
    const row = rows[(from + step) % rows.length];
    if (fold(textOf(row)).startsWith(wanted)) return row;
  }
  return null;
}

/**
 * The keys of a selectable list: ↑↓ move the selection (clamped, the first row when nothing is selected)
 * while the focus is inside the list, or anywhere but in another list for a `primary` one, unless a field,
 * menu or sheet takes them; while the list has the focus, letters typed in quick succession select the next
 * row starting with them, and ↩ runs `onEnter`. Keys with ⌘, ⌃ or ⌥ and keys already handled are left alone.
 */
export function useListKeys<R>(options: ListKeysOptions<R>): void {
  const latest = useRef(options);
  const typed = useRef({ prefix: "", at: -Infinity });
  useEffect(() => {
    latest.current = options;
  });
  useEffect(() => {
    const registered: RefObject<MountedList> = latest;
    lists.add(registered);
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || keysTaken(e.target)) return;
      if (!answers(registered.current, e.target)) return;
      const { list, rows, selected, idOf, textOf, select, onEnter } = latest.current;
      const at = rows.findIndex((row) => idOf(row) === selected);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const next = rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + delta))];
        if (next !== undefined) select(next);
        list.current?.focus();
        return;
      }
      if (document.activeElement !== list.current) return;
      if (e.key === "Enter" && !e.shiftKey && onEnter) {
        e.preventDefault();
        if (!e.repeat) onEnter();
        return;
      }
      if (e.key.length !== 1 || e.key === " ") return;
      const now = performance.now();
      const continues = now - typed.current.at < TYPE_AHEAD_MS;
      const prefix = (continues ? typed.current.prefix : "") + e.key;
      const found = rowStartingWith(rows, textOf, prefix, continues ? Math.max(at, 0) : at + 1);
      if (found !== null) {
        e.preventDefault();
        select(found);
      }
      typed.current = { prefix, at: now };
    };
    window.addEventListener("keydown", onKey);
    return () => {
      lists.delete(registered);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}
