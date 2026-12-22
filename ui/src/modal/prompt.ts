import { useSyncExternalStore } from "react";
import type { DataAttributes } from "../attributes";
import { reportWithoutHost } from "./hostless";

/** A question answered with one line of text (a name for a new list, a new name for an old one). */
export interface PromptQuestion {
  title: string;
  /** The field's accessible name and placeholder; the title without one. */
  label?: string;
  /** The text the field starts with. */
  value?: string;
  /** The action button's label, e.g. "Rename". */
  action: string;
  /** A press on the scrim answers null. Default false: the sheet stays until it is answered. */
  dismissOnScrim?: boolean;
  /** On the sheet; its field and buttons are found inside it. */
  attributes?: DataAttributes;
  /** On the Cancel button and on the action button, for automation anchors. */
  cancelAttributes?: DataAttributes;
  actionAttributes?: DataAttributes;
}

export interface OpenPrompt extends PromptQuestion {
  /** Differs per question, so the host starts each one with a fresh field. */
  id: number;
  answer: (text: string | null) => void;
}

let asked: OpenPrompt | null = null;
let lastId = 0;
let hosts = 0;
const listeners = new Set<() => void>();

function set(next: OpenPrompt | null) {
  asked = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Shows the sheet (through the window's `PromptHost`); resolves to the trimmed text, or null on Cancel
 *  or Escape (and a press on the scrim with `dismissOnScrim`). A blank text can't be sent. A new question answers the one still open with null. */
export function prompt(question: PromptQuestion): Promise<string | null> {
  reportWithoutHost("prompt", "PromptHost", () => hosts);
  return new Promise<string | null>((resolve) => {
    asked?.answer(null);
    const open: OpenPrompt = {
      ...question,
      id: ++lastId,
      answer: (text) => {
        if (asked === open) set(null);
        resolve(text);
      },
    };
    set(open);
  });
}

/** Counts a mounted `PromptHost`; returns the function that uncounts it. */
export function countHost(): () => void {
  hosts += 1;
  return () => {
    hosts -= 1;
  };
}

/** The open question, or null; for an app's debug hooks, which can also answer it. */
export const askedPrompt = (): OpenPrompt | null => asked;

/** The open question, for `PromptHost`. */
export const useOpenPrompt = (): OpenPrompt | null => useSyncExternalStore(subscribe, askedPrompt);

/** Answers an open question with null and forgets it; for an app's test setup. */
export function resetPrompt() {
  asked?.answer(null);
  set(null);
}
