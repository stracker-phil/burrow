import { useLayoutEffect, type RefObject } from "react";

/** Fits a text area's height to its text on every change of `value`; CSS min- and max-height still bound it. */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string): void {
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.style.height = "auto";
    const border = field.offsetHeight - field.clientHeight;
    field.style.height = `${field.scrollHeight + border}px`;
  }, [ref, value]);
}
