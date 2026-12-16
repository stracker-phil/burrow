import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

/** What a commit answers: the message of a value the app refuses, nothing for a saved one. */
export type FieldVerdict = string | null | void;

/** Saves a field's value, now or once the app's save answered. A promise that rejects is the app's to report. */
export type FieldCommit<T> = (value: T) => FieldVerdict | Promise<FieldVerdict>;

export interface DraftOptions {
  /** The saved value. */
  value: string;
  onCommit: FieldCommit<string>;
  /** A refusal the field knows without asking the app (a number's range). */
  check?: (draft: string) => string | null;
  /** An empty draft is not saved: the saved value comes back. */
  required?: boolean;
  /** Arrow-key and spinner steps of a number input commit too, after a pause. */
  commitSteps?: boolean;
}

interface Refusal {
  draft: string;
  message: string;
}

/** A pause after the last spinner step, so holding the arrow saves once. */
const STEP_PAUSE_MS = 300;

/** The draft of a field that commits on blur or Return, for an app's own field beside `DraftField`: spread
 *  `onChange`, `onBlur` and `onKeyDown` on the input, show `text` and `error`. A refused draft stays with its message, Escape brings
 *  the saved value back, and a saved value that changes elsewhere replaces what is shown unless a draft is
 *  being typed or stands refused. */
export function useDraft({ value, onCommit, check, required = false, commitSteps = false }: DraftOptions) {
  const [text, setText] = useState(value);
  const [dirty, setDirty] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [saved, setSaved] = useState(value);
  if (saved !== value) {
    setSaved(value);
    if (!dirty) {
      setText(value);
      setRefusal(null);
    }
  }

  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  /** Counts commits and edits: an answer to an earlier draft no longer counts. */
  const turn = useRef(0);
  /** The draft whose answer is awaited: blur after Return does not send it twice. */
  const awaited = useRef<string | null>(null);
  const stepTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(stepTimer.current), []);

  const restore = () => {
    clearTimeout(stepTimer.current);
    turn.current += 1;
    awaited.current = null;
    setText(value);
    setDirty(false);
    setRefusal(null);
  };

  const commit = (draft: string) => {
    clearTimeout(stepTimer.current);
    if (draft === value || (required && !draft.trim())) return restore();
    if (draft === refusal?.draft || draft === awaited.current) return;
    turn.current += 1;
    awaited.current = draft;
    const mine = turn.current;
    const settle = (verdict: FieldVerdict) => {
      if (mine !== turn.current) return;
      awaited.current = null;
      if (verdict) return setRefusal({ draft, message: verdict });
      setRefusal(null);
      setDirty(false);
      // Saved under another spelling (trimmed, clamped): show what was saved.
      if (latest.current !== value) setText(latest.current);
    };
    const known = check?.(draft);
    if (known) return settle(known);
    const verdict = onCommit(draft);
    // A rejected save keeps the draft for another try; reporting the failure is the app's.
    const retry = () => {
      if (mine === turn.current) awaited.current = null;
    };
    if (verdict instanceof Promise) void verdict.then(settle, retry);
    else settle(verdict);
  };

  return {
    text,
    error: refusal?.message ?? null,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value;
      turn.current += 1;
      awaited.current = null;
      setText(next);
      setDirty(true);
      clearTimeout(stepTimer.current);
      // Typing reports an inputType; spinner clicks and arrow-key steps do not.
      const stepped = commitSteps && !(event.nativeEvent as InputEvent).inputType;
      if (stepped && !check?.(next)) stepTimer.current = setTimeout(() => commit(next), STEP_PAUSE_MS);
    },
    onBlur: () => {
      if (dirty) commit(text);
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      // WebKit reports the key press that ends a composition with `isComposing` false and key code 229.
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
      if (event.key === "Enter" && dirty) commit(text);
      if (event.key !== "Escape" || !dirty) return;
      // This Escape is the field's; the next one is the window's.
      event.preventDefault();
      event.stopPropagation();
      restore();
    },
  };
}
