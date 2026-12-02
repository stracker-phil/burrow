import type { KeyboardEvent } from "react";

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** The arrow keys of a `radiogroup`, as native radio buttons have them: the next or previous radio takes the
 *  focus and is chosen (by its click), around the ends. */
export function onRadioGroupKeyDown(event: KeyboardEvent<HTMLElement>) {
  const step = STEPS[event.key];
  if (!step || event.metaKey || event.ctrlKey || event.altKey) return;
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
  const at = radios.indexOf(document.activeElement as HTMLElement);
  if (at === -1) return;
  event.preventDefault();
  const next = radios[(at + step + radios.length) % radios.length];
  next.focus();
  next.click();
}

/** One tab stop per group: the chosen radio, or the first while none is chosen. */
export const radioTabIndex = (checked: boolean, anyChecked: boolean, first: boolean) => (checked || (!anyChecked && first) ? 0 : -1);
