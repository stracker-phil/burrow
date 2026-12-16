import { chordLabel } from "./chord";

const MODIFIERS = "⌃⌥⇧⌘";

/** A shortcut label as its key caps: one per modifier, one for the key (`⇧⌘K` → ⇧, ⌘, K; `⌘Space` → ⌘, Space);
 *  a bare `⌘`-like key stays whole. */
export function keyCaps(label: string): string[] {
  let key = 0;
  while (key < label.length - 1 && MODIFIERS.includes(label[key])) key += 1;
  return [...label.slice(0, key), label.slice(key)].filter(Boolean);
}

/** One `kbd` per cap, for a row that names its shortcut itself. */
export function KeycapList({ caps }: { caps: string[] }) {
  return caps.map((cap, at) => (
    <kbd key={at} className="keycap">
      {cap}
    </kbd>
  ));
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
      <KeycapList caps={keyCaps(label)} />
    </span>
  );
}
