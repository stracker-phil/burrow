import { useSyncExternalStore } from "react";

export type ToastKind = "success" | "info" | "error";

export interface ToastAction {
  label: string;
  /** Running it dismisses the toast. */
  run: () => void;
  /** Overrides how long the toast stays. */
  ttlMs?: number;
}

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  /** How often the same message was reported while it was showing; shown as ×N instead of a second toast. */
  count: number;
  /** A button in the toast, e.g. Undo. */
  action?: ToastAction;
}

/** More than this many at once and the oldest goes. */
const MAX_TOASTS = 5;

let shown: readonly Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: readonly Toast[]) {
  shown = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Shows a toast in every mounted `Toasts`. The same plain message while it still shows adds to its count
 *  and restarts its time; a toast with an action always stands alone. Returns the toast's id. */
export function toast(kind: ToastKind, message: string, action?: ToastAction): number {
  const same = action ? undefined : shown.find((t) => !t.action && t.kind === kind && t.message === message);
  if (same) {
    set(shown.map((t) => (t === same ? { ...t, count: t.count + 1 } : t)));
    return same.id;
  }
  const id = nextId++;
  set([...shown, { id, kind, message, count: 1, action }].slice(-MAX_TOASTS));
  return id;
}

export function dismissToast(id: number) {
  set(shown.filter((t) => t.id !== id));
}

/** The toasts showing now, oldest first. */
export const shownToasts = (): readonly Toast[] => shown;

/** The toasts showing now; the component renders again when they change. */
export const useToasts = (): readonly Toast[] => useSyncExternalStore(subscribe, shownToasts);

/** Forgets every toast; for an app's test setup. */
export function resetToasts() {
  set([]);
}
