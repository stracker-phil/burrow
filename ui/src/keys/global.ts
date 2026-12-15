import { chordLabel, type Chord } from "./chord";

/** A key another program already holds, by its stored binding and what it does there. */
export interface TakenShortcut {
  binding: string;
  label: string;
}

const NAMED_KEYS = new Set(["Space", "Enter", "Backspace", "Delete", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const PUNCTUATION = ",./\\;'[]-=`";
const isFunctionKey = (key: string) => /^F\d{1,2}$/.test(key);

/** Whether a system-wide shortcut may be `chord`: a letter, digit, punctuation, named or function key, with ⌘, ⌃
 *  or ⌥ unless it is a function key (a plain letter would fire while the owner types in another app). For
 *  `ShortcutItem.accepts` of a global shortcut's row. */
export function acceptsGlobal({ key, mod, ctrl, alt }: Chord): boolean {
  const known = /^[A-Z0-9]$/.test(key) || (key.length === 1 && PUNCTUATION.includes(key)) || NAMED_KEYS.has(key) || isFunctionKey(key);
  return known && (mod || ctrl || alt || isFunctionKey(key));
}

/** Keys macOS holds system-wide, which a global shortcut would take from it. */
export const SYSTEM_SHORTCUTS: readonly TakenShortcut[] = [
  { binding: "Mod+Space", label: "Spotlight" },
  { binding: "Mod+Alt+Space", label: "Finder Search" },
  { binding: "Ctrl+Space", label: "Input Sources" },
  { binding: "Mod+Ctrl+Space", label: "Emoji & Symbols" },
  { binding: "Mod+Tab", label: "App Switcher" },
  { binding: "Mod+`", label: "Next Window" },
  { binding: "Mod+Alt+Escape", label: "Force Quit" },
  { binding: "Mod+Ctrl+Q", label: "Lock Screen" },
  { binding: "Mod+Shift+3", label: "Screenshot" },
  { binding: "Mod+Shift+4", label: "Screenshot of Selection" },
  { binding: "Mod+Shift+5", label: "Screenshot Tool" },
];

/** What in `taken` already holds `binding`, in any spelling (`shift+cmd+k`, `Mod+Shift+K`). */
export function findTakenShortcut(binding: string | null | undefined, taken: readonly TakenShortcut[]): TakenShortcut | undefined {
  const wanted = chordLabel(binding);
  return wanted ? taken.find((entry) => chordLabel(entry.binding) === wanted) : undefined;
}
