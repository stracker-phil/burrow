import { useCallback, useEffect, useRef } from "react";

type Timer = ReturnType<typeof setTimeout>;

export interface AutosaveOptions<T> {
  /** A draft is saved once it has not changed for this long. */
  delayMs: number;
  /** A draft that keeps changing (steady typing) is saved after this long all the same; without it only a
   *  pause saves. */
  maxWaitMs?: number;
  save: (value: T) => Promise<void>;
  /** A failed save; the draft stays dirty, so the next change or `flush` tries again. */
  onError: (error: unknown) => void;
}

export interface Autosave<T> {
  /** A new draft, saved after `delayMs` without further changes (or `maxWaitMs` after the first unsaved one). */
  change: (value: T) => void;
  /** Saves a dirty draft now; resolves once the save is through. */
  flush: () => Promise<void>;
  /** Drops an unsaved draft, e.g. when another document loads. */
  reset: () => void;
  isDirty: () => boolean;
}

/** Saves a draft a moment after the last change, and during steady changes at least every `maxWaitMs`.
 *  Saves run one after another, never two at once; a draft still waiting when the component unmounts is
 *  saved on time all the same. */
export function useAutosave<T>({ delayMs, maxWaitMs, save, onError }: AutosaveOptions<T>): Autosave<T> {
  const draft = useRef<{ value: T } | null>(null);
  const dirty = useRef(false);
  const pause = useRef<Timer | undefined>(undefined);
  const deadline = useRef<Timer | undefined>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const handlers = useRef({ save, onError });
  useEffect(() => {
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
      try {
        await handlers.current.save(pending.value);
      } catch (error) {
        // A draft dropped by `reset` meanwhile stays dropped; a newer one is dirty already.
        if (draft.current === pending) dirty.current = true;
        handlers.current.onError(error);
      }
    });
    return chain.current;
  }, [stopTimers]);

  const change = useCallback(
    (value: T) => {
      draft.current = { value };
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
    draft.current = null;
    dirty.current = false;
  }, [stopTimers]);

  const isDirty = useCallback(() => dirty.current, []);

  return { change, flush, reset, isDirty };
}
