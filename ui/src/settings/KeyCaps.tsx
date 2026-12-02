import { chordLabel } from "../keys/chord";

const MODIFIER_SYMBOLS = "⌃⌥⇧⌘";

/** The label's modifiers one by one, then the key (`⇧⌘K` → `⇧`, `⌘`, `K`); a bare `⌘`-like key stays whole. */
function capsOf(label: string): string[] {
  const chars = [...label];
  let modifiers = 0;
  while (modifiers < chars.length - 1 && MODIFIER_SYMBOLS.includes(chars[modifiers])) modifiers += 1;
  return [...chars.slice(0, modifiers), chars.slice(modifiers).join("")];
}

export interface KeyCapsProps {
  /** A binding in stored form (`Mod+Shift+K`) or a Tauri accelerator; null for none. */
  binding: string | null | undefined;
  className?: string;
}

/** A shortcut as key caps, one per key, read out as one label; nothing without a binding. */
export function KeyCaps({ binding, className }: KeyCapsProps) {
  const label = chordLabel(binding);
  if (!label) return null;
  return (
    <span className={className ? `keycaps ${className}` : "keycaps"} role="img" aria-label={label}>
      {capsOf(label).map((cap, at) => (
        <kbd key={at} className="keycap" aria-hidden="true">
          {cap}
        </kbd>
      ))}
    </span>
  );
}
