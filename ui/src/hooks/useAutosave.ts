import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { createAutosave, type Autosave, type AutosaveOptions, type StandingAutosave } from "./autosave";

/** Saves a draft a moment after the last change, and during steady changes at least every `maxWaitMs`.
 *  Saves run one after another, never two at once. A waiting draft is saved at once when the window hides or
 *  the page unloads, and when the component unmounts. */
export function useAutosave<T>({ delayMs, maxWaitMs, save, onError }: AutosaveOptions<T>): Autosave<T> {
  // The core reads these at each change, so a draft keeps the `save` of its render.
  const options = useRef<AutosaveOptions<T>>({ delayMs, maxWaitMs, save, onError });
  useLayoutEffect(() => {
    options.current.delayMs = delayMs;
    options.current.maxWaitMs = maxWaitMs;
    options.current.save = save;
    options.current.onError = onError;
  });
  const core = useRef<StandingAutosave<T> | null>(null);
  // Made on first use, so a change from a child's mount effect, which runs first, is kept.
  const live = useCallback(() => (core.current ??= createAutosave(options.current)), []);

  useEffect(() => {
    const autosave = live();
    return () => {
      core.current = null;
      void autosave.dispose();
    };
  }, [live]);

  const change = useCallback((value: T) => live().change(value), [live]);
  const flush = useCallback(() => core.current?.flush() ?? Promise.resolve(), []);
  const reset = useCallback(() => core.current?.reset(), []);
  const isDirty = useCallback(() => core.current?.isDirty() ?? false, []);
  return useMemo(() => ({ change, flush, reset, isDirty }), [change, flush, reset, isDirty]);
}
