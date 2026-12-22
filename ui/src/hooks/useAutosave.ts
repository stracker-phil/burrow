import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

type Timer = ReturnType<typeof setTimeout>;

export interface AutosaveOptions<T> {
  /** A draft is saved once it has not changed for this long. */
  delayMs: number;
  /** A draft that keeps changing (steady typing) is saved after this long all the same; without it only a
   *  pause saves. */
  maxWaitMs?: number;
  /** Saves a draft; the one passed when the draft was made, so a draft saved later still goes where it was
   *  typed. */
  save: (value: T) => Promise<void>;
  /** A failed save; the draft stays dirty, so the next change or `flush` tries again. */
  onError: (error: unknown) => void;
}

export interface Autosave<T> {
  /** A new draft, saved after `delayMs` without further changes (or `maxWaitMs` after the first unsaved one). */
  change: (value: T) => void;
  /** Saves a dirty draft now; resolves once the save is through. */
  flush: () => Promise<void>;
  /** Drops an unsaved draft, also one waiting behind a running save, e.g. when another document loads. */
  reset: () => void;
  isDirty: () => boolean;
}

interface Draft<T> {
  value: T;
  save: (value: T) => Promise<void>;
  /** The `reset` count it was made under: a reset since drops it. */
  generation: number;
}

/** The flush of every mounted autosave, for `flushAutosaves`. */
const mounted = new Set<() => Promise<void>>();

/** Saves every dirty draft of the window now and resolves once all saves are through, also those already
 *  running: for an app's close or quit handler. */
export async function flushAutosaves(): Promise<void> {
  await Promise.all([...mounted].map((flush) => flush()));
}

/** Saves a draft a moment after the last change, and during steady changes at least every `maxWaitMs`.
 *  Saves run one after another, never two at once. A waiting draft is saved at once when the window hides or
 *  the page unloads, and when the component unmounts. */
export function useAutosave<T>({ delayMs, maxWaitMs, save, onError }: AutosaveOptions<T>): Autosave<T> {
  const draft = useRef<Draft<T> | null>(null);
  const dirty = useRef(false);
  const generation = useRef(0);
  const pause = useRef<Timer | undefined>(undefined);
  const deadline = useRef<Timer | undefined>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const handlers = useRef({ save, onError });
  useLayoutEffect(() => {
    handlers.current = { save, onError };
  });

  const stopTimers = useCallback(() => {
    clearTimeout(pause.current);
    clearTimeout(deadline.current);
    pause.current = undefined;
    deadline.current = undefined;
  }, []);

  const flush = useCallback((): Promise<void> => {
    stopTimers();
    const pending = draft.current;
    if (!dirty.current || pending === null) return chain.current;
    dirty.current = false;
    chain.current = chain.current.then(async () => {
      if (pending.generation !== generation.current) return;
      try {
        await pending.save(pending.value);
      } catch (error) {
        // A draft dropped by `reset` meanwhile stays dropped; a newer one is dirty already.
        if (draft.current === pending) dirty.current = true;
        handlers.current.onError(error);
      }
    });
    return chain.current;
  }, [stopTimers]);

  useEffect(() => {
    const now = () => void flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") now();
    };
    mounted.add(flush);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", now);
    return () => {
      mounted.delete(flush);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", now);
      now();
    };
  }, [flush]);

  const change = useCallback(
    (value: T) => {
      draft.current = { value, save: handlers.current.save, generation: generation.current };
      dirty.current = true;
      clearTimeout(pause.current);
      pause.current = setTimeout(() => void flush(), delayMs);
      if (maxWaitMs !== undefined && deadline.current === undefined) {
        deadline.current = setTimeout(() => void flush(), maxWaitMs);
      }
    },
    [delayMs, maxWaitMs, flush],
  );

  const reset = useCallback(() => {
    stopTimers();
    generation.current += 1;
    draft.current = null;
    dirty.current = false;
  }, [stopTimers]);

  const isDirty = useCallback(() => dirty.current, []);

  return { change, flush, reset, isDirty };
}
