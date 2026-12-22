import { useLayoutEffect, type RefObject } from "react";

/** Fits a text area's height to its text on every change of `value`, and again when its lines rewrap: the
 *  field's width changes (a splitter, the window) or the text size does (`applyTextSize`). CSS min- and
 *  max-height still bound it. */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string): void {
  useLayoutEffect(() => {
    const field = ref.current;
    if (field) fit(field);
  }, [ref, value]);

  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    // Its own height changes with every fit; only a new width rewraps the lines.
    let width = field.clientWidth;
    const resized = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      fit(field);
    });
    resized.observe(field);
    const textSize = new MutationObserver(() => fit(field));
    textSize.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    return () => {
      resized.disconnect();
      textSize.disconnect();
    };
  }, [ref]);
}

function fit(field: HTMLTextAreaElement) {
  field.style.height = "auto";
  const border = field.offsetHeight - field.clientHeight;
  field.style.height = `${field.scrollHeight + border}px`;
}
