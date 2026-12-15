import type { PageCommand } from "../commands/registry";
import { textsOf } from "../texts";
import { TEXT_SIZES } from "./TextSizeRow";

export interface TextSizeCommandTexts {
  larger: string;
  smaller: string;
  reset: string;
}

const TEXTS: TextSizeCommandTexts = {
  larger: "Larger text",
  smaller: "Smaller text",
  reset: "Default text size",
};

export interface TextSizeCommandsOptions<T extends string> {
  /** The chosen step's id now; read when a command runs. */
  current: () => T | null;
  /** Stores the new step; the app applies it with `applyTextSize` as for its Settings row. */
  save: (size: T) => void;
  /** The step ⌘0 goes back to. */
  reset: T;
  /** The steps, smallest first; `TEXT_SIZES` without it. */
  sizes?: readonly { id: T }[];
  texts?: Partial<TextSizeCommandTexts>;
}

/** The step `by` steps from `current`; past the smallest or largest it stays. An unknown `current` counts from
 *  the first step. */
export function nextTextSize<T extends string>(sizes: readonly { id: T }[], current: T | null, by: 1 | -1): T {
  const at = Math.max(0, sizes.findIndex((step) => step.id === current));
  return sizes[Math.min(Math.max(at + by, 0), sizes.length - 1)].id;
}

/** `zoom.in` (⌘=), `zoom.out` (⌘-) and `zoom.reset` (⌘0) over the text size steps, for `registerPageCommands`.
 *  They repeat while held and run above overlays; a step that is already chosen is not saved again. */
export function textSizeCommands<T extends string>({ current, save, reset, sizes, texts }: TextSizeCommandsOptions<T>): PageCommand[] {
  const words = textsOf(TEXTS, texts);
  const steps = sizes ?? (TEXT_SIZES as readonly { id: string }[] as readonly { id: T }[]);
  const choose = (size: T) => {
    if (size !== current()) save(size);
  };
  return [
    { id: "zoom.in", title: words.larger, defaultBinding: "Mod+=", repeatable: true, aboveOverlays: true, run: () => choose(nextTextSize(steps, current(), 1)) },
    { id: "zoom.out", title: words.smaller, defaultBinding: "Mod+-", repeatable: true, aboveOverlays: true, run: () => choose(nextTextSize(steps, current(), -1)) },
    { id: "zoom.reset", title: words.reset, defaultBinding: "Mod+0", aboveOverlays: true, run: () => choose(reset) },
  ];
}
