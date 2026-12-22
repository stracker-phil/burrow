import { useSyncExternalStore } from "react";
import type { DataAttributes } from "../attributes";
import { reportWithoutHost } from "./hostless";

/** A question that interrupts before something is lost. */
export interface Question {
  title: string;
  text: string;
  /** The action button's label, e.g. "Delete". */
  action: string;
  /** The cancel button's label, when "Cancel" says too little ("Keep Editing"). */
  cancel?: string;
  /** The button focus starts on, which Return presses. Default "cancel"; "action" for a question whose
   *  answer is usually yes. */
  defaultButton?: "cancel" | "action";
  /** A list under the text: the items the action affects. */
  items?: readonly string[];
  /** Nothing is lost: the action button is the primary one, not the red one. */
  safe?: boolean;
  /** A press on the scrim answers false. Default false: the sheet stays until it is answered. */
  dismissOnScrim?: boolean;
  /** On the sheet; its buttons are found inside it. */
  attributes?: DataAttributes;
  /** On the Cancel button and on the action button, for automation anchors. */
  cancelAttributes?: DataAttributes;
  actionAttributes?: DataAttributes;
  /** The action itself: the sheet stays open while it runs (its buttons off, Escape and the scrim ignored)
   *  and closes once it succeeds; a failure shows its message in the sheet, which stays open to try again or
   *  cancel. `confirm` resolves true only after it succeeded. */
  run?: () => Promise<void>;
}

export interface Confirmation extends Question {
  /** Differs per question, so the host starts each one with a fresh state. */
  id: number;
  answer: (confirmed: boolean) => void;
}

interface Pending {
  question: Question;
  resolve: (confirmed: boolean) => void;
}

let asked: Confirmation | null = null;
let running: Confirmation | null = null;
let lastId = 0;
let hosts = 0;
const waiting: Pending[] = [];
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function set(next: Confirmation | null) {
  asked = next;
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function ask({ question, resolve }: Pending) {
  const previous = asked;
  const confirmation: Confirmation = {
    ...question,
    id: ++lastId,
    answer: (confirmed) => {
      resolve(confirmed);
      if (asked !== confirmation) return;
      // Left while its run hangs: the window takes questions again, and the run's end changes nothing.
      if (running === confirmation) running = null;
      set(null);
      const next = waiting.shift();
      if (next) ask(next);
    },
  };
  // Shown before the previous one is answered, so that answer doesn't let a waiting question in.
  set(confirmation);
  previous?.answer(false);
}

/** Shows the sheet (through the window's `ConfirmHost`); resolves true when the person confirms, false on
 *  Cancel or Escape (and a press on the scrim with `dismissOnScrim`). A new question answers the one still open with false; while that
 *  one's `run` is under way, the new one waits until it is answered. */
export function confirm(question: Question): Promise<boolean> {
  reportWithoutHost("confirm", "ConfirmHost", () => hosts);
  return new Promise<boolean>((resolve) => {
    if (running) waiting.push({ question, resolve });
    else ask({ question, resolve });
  });
}

/** Runs the question's action; for `ConfirmHost`. */
export async function runConfirmed(confirmation: Confirmation, run: () => Promise<void>) {
  running = confirmation;
  notify();
  try {
    await run();
  } finally {
    if (running === confirmation) {
      running = null;
      notify();
    }
  }
}

/** Whether `confirmation`'s run is under way, kept across a host that mounts again meanwhile; for `ConfirmHost`. */
export const useRunning = (confirmation: Confirmation): boolean => useSyncExternalStore(subscribe, () => running === confirmation);

/** Counts a mounted `ConfirmHost`; returns the function that uncounts it. */
export function countHost(): () => void {
  hosts += 1;
  return () => {
    hosts -= 1;
  };
}

/** The open question, or null; for an app's debug hooks, which can also answer it. */
export const askedConfirmation = (): Confirmation | null => asked;

/** The open question, for `ConfirmHost`. */
export const useConfirmation = (): Confirmation | null => useSyncExternalStore(subscribe, askedConfirmation);

/** Answers the open question and any waiting one with false and forgets them; for an app's test setup. */
export function resetConfirm() {
  running = null;
  notify();
  for (const { resolve } of waiting.splice(0)) resolve(false);
  asked?.answer(false);
  set(null);
}
