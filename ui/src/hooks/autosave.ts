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
  /** A draft waits, or a save is queued or running: a close or quit handler awaits `flush` first. */
  isDirty: () => boolean;
}

export interface StandingAutosave<T> extends Autosave<T> {
  /** Saves a waiting draft, then stops saving on unload and leaves `flushAutosaves`; resolves after the save. */
  dispose: () => Promise<void>;
}

interface Draft<T> {
  value: T;
  save: (value: T) => Promise<void>;
  /** The `reset` count it was made under: a reset since drops it. */
  generation: number;
}

interface Live {
  flush: () => Promise<void>;
  /** Drops the draft and stops listening, without saving. */
  forget: () => void;
}

/** Every autosave not disposed, for `flushAutosaves`. */
const live = new Set<Live>();

/** Saves every dirty draft of the window now and resolves once all saves are through, also those already
 *  running: for an app's close or quit handler. */
export async function flushAutosaves(): Promise<void> {
  await Promise.all([...live].map((autosave) => autosave.flush()));
}

/** Forgets every autosave of the window without saving (`resetWindowState`). */
export function resetAutosaves() {
  for (const autosave of [...live]) autosave.forget();
}

/** An autosave outside React, e.g. in a store slice: saves a draft a moment after the last change, during
 *  steady changes at least every `maxWaitMs`, one save at a time, and at once when the window hides or the
 *  page unloads. `options` is read at each change, so its `save` may be swapped. Live until `dispose`. */
export function createAutosave<T>(options: AutosaveOptions<T>): StandingAutosave<T> {
  let draft: Draft<T> | null = null;
  let dirty = false;
  /** Saves queued or running; a draft counts as unsaved until its save is through. */
  let saving = 0;
  let generation = 0;
  let pause: Timer | undefined;
  let deadline: Timer | undefined;
  let chain: Promise<void> = Promise.resolve();

  const stopTimers = () => {
    clearTimeout(pause);
    clearTimeout(deadline);
    pause = undefined;
    deadline = undefined;
  };

  const flush = (): Promise<void> => {
    stopTimers();
    const pending = draft;
    if (!dirty || pending === null) return chain;
    dirty = false;
    saving += 1;
    chain = chain.then(async () => {
      try {
        if (pending.generation === generation) await pending.save(pending.value);
      } catch (error) {
        // A draft dropped by `reset` meanwhile stays dropped; a newer one is dirty already.
        if (draft === pending) dirty = true;
        options.onError(error);
      } finally {
        saving -= 1;
      }
    });
    return chain;
  };

  const reset = () => {
    stopTimers();
    generation += 1;
    draft = null;
    dirty = false;
  };

  const now = () => void flush();
  const onVisibility = () => {
    if (document.visibilityState === "hidden") now();
  };
  const stopListening = () => {
    live.delete(entry);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", now);
  };
  const entry: Live = {
    flush,
    forget: () => {
      reset();
      stopListening();
    },
  };
  live.add(entry);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", now);

  return {
    change(value) {
      draft = { value, save: options.save, generation };
      dirty = true;
      clearTimeout(pause);
      pause = setTimeout(now, options.delayMs);
      if (options.maxWaitMs !== undefined && deadline === undefined) deadline = setTimeout(now, options.maxWaitMs);
    },
    flush,
    reset,
    isDirty: () => dirty || saving > 0,
    dispose() {
      stopListening();
      return flush();
    },
  };
}
