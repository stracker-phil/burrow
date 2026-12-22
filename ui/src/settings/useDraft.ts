import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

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
  /** Whether a draft means the saved value under another spelling (`05` for `5`): it is not saved, and the
   *  saved spelling comes back. */
  same?: (draft: string, saved: string) => boolean;
}

interface Refusal {
  draft: string;
  message: string;
}

/** A save handed to the app whose answer has not come yet. */
interface Pending {
  draft: string;
  answer: Promise<FieldVerdict>;
}

interface Snapshot {
  text: string;
  dirty: boolean;
  refusal: Refusal | null;
  options: DraftOptions;
}

type Decision = "send" | "follow" | "restore" | "keep";

/** What a commit of `draft` does: while a save is awaited, a draft is measured against that save, not
 *  against the value it is about to replace. */
function decide(draft: string, pending: Pending | null, { refusal, options }: Snapshot): Decision {
  const { value, required, same, check } = options;
  const matches = (other: string) => draft === other || !!same?.(draft, other);
  if (pending && matches(pending.draft)) return "follow";
  if ((!pending && matches(value)) || (required && !draft.trim())) return "restore";
  if (draft === refusal?.draft || check?.(draft)) return "keep";
  return "send";
}

/** A pause after the last spinner step, so holding the arrow saves once. */
const STEP_PAUSE_MS = 300;

/** The draft of a field that commits on blur or Return, for an app's own field beside `DraftField`: spread
 *  `onChange`, `onBlur` and `onKeyDown` on the input, show `text` and `error`. A refused draft stays with its message, Escape brings
 *  the saved value back, and a saved value that changes elsewhere replaces what is shown unless a draft is
 *  being typed or stands refused. A field that goes away with a draft the checks accept commits it, as a
 *  blur would. */
export function useDraft(options: DraftOptions) {
  const { value, onCommit, check, commitSteps = false } = options;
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

  // Read by answers that arrive later and by the unmount commit; a layout effect, so an answer that lands
  // right after the render with the new value already sees it.
  const now = useRef<Snapshot>({ text, dirty, refusal, options });
  useLayoutEffect(() => {
    now.current = { text, dirty, refusal, options };
  });
  /** Counts commits and edits: an answer to an earlier draft no longer counts. */
  const turn = useRef(0);
  const pending = useRef<Pending | null>(null);
  const stepTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(stepTimer.current);
      const state = now.current;
      if (!state.dirty || decide(state.text, pending.current, state) !== "send") return;
      const verdict = state.options.onCommit(state.text);
      // No field is left to show a refusal or keep the draft for another try.
      if (verdict instanceof Promise) verdict.catch(() => undefined);
    },
    [],
  );

  const settle = (mine: number, draft: string) => (verdict: FieldVerdict) => {
    if (mine !== turn.current) return;
    if (verdict) {
      setRefusal({ draft, message: verdict });
      setDirty(true);
      return;
    }
    setRefusal(null);
    setDirty(false);
    // Saved under another spelling (trimmed, clamped): show what was saved. A value that has not moved may
    // still be on its way (a refetch after the save), so a clean field takes it on its next blur.
    const current = now.current.options.value;
    if (current !== value) setText(current);
  };

  /** Waits for the answer of a save already handed over instead of sending the draft again. */
  const follow = ({ draft, answer }: Pending) => {
    turn.current += 1;
    setText(draft);
    setRefusal(null);
    const mine = turn.current;
    void answer.then(settle(mine, draft), () => undefined);
  };

  const restore = () => {
    clearTimeout(stepTimer.current);
    if (pending.current) return follow(pending.current);
    turn.current += 1;
    setText(value);
    setDirty(false);
    setRefusal(null);
  };

  const commit = (draft: string) => {
    clearTimeout(stepTimer.current);
    const decision = decide(draft, pending.current, now.current);
    if (decision === "follow" && pending.current) return follow(pending.current);
    if (decision === "restore") return restore();
    const known = check?.(draft);
    if (decision === "keep" && !known) return;
    turn.current += 1;
    const mine = turn.current;
    if (known) return settle(mine, draft)(known);
    const verdict = onCommit(draft);
    if (!(verdict instanceof Promise)) return settle(mine, draft)(verdict);
    const sent: Pending = { draft, answer: verdict };
    pending.current = sent;
    const done = () => {
      if (pending.current === sent) pending.current = null;
    };
    // A rejected save keeps the draft for another try; reporting the failure is the app's.
    void verdict.then(done, done);
    void verdict.then(settle(mine, draft), () => undefined);
  };

  return {
    text,
    error: refusal?.message ?? null,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value;
      turn.current += 1;
      setText(next);
      setDirty(true);
      clearTimeout(stepTimer.current);
      // Typing reports an inputType; spinner clicks and arrow-key steps do not.
      const stepped = commitSteps && !(event.nativeEvent as InputEvent).inputType;
      if (stepped && !check?.(next)) stepTimer.current = setTimeout(() => commit(next), STEP_PAUSE_MS);
    },
    onBlur: () => {
      if (dirty) commit(text);
      else if (!refusal && text !== value) setText(value);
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
