/** One key with its modifiers; `mod` is ⌘. `key` is an upper-case character (`K`, `1`, `\`) or a
 *  `KeyboardEvent.key` name (`Enter`, `ArrowUp`, `Space`). */
export interface Chord {
  mod: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

/** The part of a `KeyboardEvent` a chord is read from, so tests and recorders can pass plain objects. */
export interface KeyLike {
  key: string;
  /** The physical key (`KeyK`, `Digit1`, `Minus`), used when `key` is a composed or non-Latin character. */
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

type Modifier = "mod" | "ctrl" | "alt" | "shift";

const STORED_ORDER: readonly [Modifier, string][] = [
  ["mod", "Mod"],
  ["ctrl", "Ctrl"],
  ["alt", "Alt"],
  ["shift", "Shift"],
];

const LABEL_ORDER: readonly [Modifier, string][] = [
  ["ctrl", "⌃"],
  ["alt", "⌥"],
  ["shift", "⇧"],
  ["mod", "⌘"],
];

/** Lower-case spellings a stored binding or a Tauri accelerator may use. */
const MODIFIER_NAMES: Record<string, Modifier> = {
  mod: "mod",
  cmd: "mod",
  command: "mod",
  meta: "mod",
  super: "mod",
  cmdorctrl: "mod",
  commandorcontrol: "mod",
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  option: "alt",
  opt: "alt",
  shift: "shift",
};

const KEY_LABELS: Record<string, string> = {
  Enter: "↩",
  Escape: "⎋",
  Tab: "⇥",
  Backspace: "⌫",
  Delete: "⌦",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  PageUp: "⇞",
  PageDown: "⇟",
  Home: "↖",
  End: "↘",
};

/** Lower-case key names, Tauri's accelerator names among them, to the name a chord holds. */
const KEY_NAMES: Record<string, string> = {
  ...Object.fromEntries(Object.keys(KEY_LABELS).map((name) => [name.toLowerCase(), name])),
  space: "Space",
  return: "Enter",
  esc: "Escape",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  backslash: "\\",
  bracketleft: "[",
  bracketright: "]",
  comma: ",",
  period: ".",
  slash: "/",
  semicolon: ";",
  quote: "'",
  minus: "-",
  equal: "=",
  backquote: "`",
};

const NOT_A_KEY = ["Meta", "Control", "Alt", "Shift", "CapsLock", "Fn", "Dead", "Unidentified", "Process"];

/** `F1` to `F24` in upper case and without a leading zero; null for any other text. */
function functionKey(key: string): string | null {
  const number = /^f(\d{1,2})$/i.exec(key)?.[1];
  return number !== undefined && Number(number) >= 1 && Number(number) <= 24 ? `F${Number(number)}` : null;
}

function canonicalKey(key: string): string | null {
  if (key === " ") return "Space";
  if (key.length === 1) {
    // `ß` upper-cases to `SS`, which would read as two keys.
    const upper = key.toUpperCase();
    return upper.length === 1 ? upper : key;
  }
  if (NOT_A_KEY.some((name) => name.toLowerCase() === key.toLowerCase())) return null;
  return functionKey(key) ?? KEY_NAMES[key.toLowerCase()] ?? key;
}

/** The character ⇧ types on each US punctuation and digit key, to the key itself. With ⌘ or ⌃ held a key is
 *  named by its unshifted character, so ⇧⌘. is `Mod+Shift+.` however it was written or reported. */
const UNSHIFTED: Record<string, string> = {
  "~": "`",
  "!": "1",
  "@": "2",
  "#": "3",
  $: "4",
  "%": "5",
  "^": "6",
  "&": "7",
  "*": "8",
  "(": "9",
  ")": "0",
  _: "-",
  "+": "=",
  "{": "[",
  "}": "]",
  "|": "\\",
  ":": ";",
  '"': "'",
  "<": ",",
  ">": ".",
  "?": "/",
};

/** Splits on `+`; a trailing `++` (or a bare `+`) is the `+` key, as in `Mod+Shift++`. */
function splitBinding(binding: string): string[] {
  if (binding === "+") return ["+"];
  if (binding.endsWith("++")) return [...binding.slice(0, -2).split("+"), "+"];
  return binding.split("+");
}

/** Reads a stored binding (`Mod+Shift+K`, in any case and order) or a Tauri accelerator (`CmdOrCtrl+Up`);
 *  null for text that names no single key. */
export function parseBinding(binding: string): Chord | null {
  const chord: Chord = { mod: false, ctrl: false, alt: false, shift: false, key: "" };
  for (const raw of splitBinding(binding.trim())) {
    const part = raw.trim();
    const modifier = MODIFIER_NAMES[part.toLowerCase()];
    if (modifier) {
      chord[modifier] = true;
      continue;
    }
    const key = part && !chord.key ? canonicalKey(part) : null;
    if (!key) return null;
    chord.key = key;
  }
  if (!chord.key) return null;
  if (chord.shift && (chord.mod || chord.ctrl)) chord.key = UNSHIFTED[chord.key] ?? chord.key;
  return chord;
}

/** The one spelling a chord is stored and compared in: `Mod+Ctrl+Alt+Shift+Key`. */
export function formatBinding(chord: Chord): string {
  return [...STORED_ORDER.filter(([modifier]) => chord[modifier]).map(([, name]) => name), chord.key].join("+");
}

/** What a tooltip, a key cap or a menu row shows for a chord or a binding, as macOS writes it (`⇧⌘K`, `⌥↩`);
 *  empty for none or an unreadable binding. */
export function chordLabel(chord: Chord | string | null | undefined): string {
  const parsed = typeof chord === "string" ? parseBinding(chord) : chord;
  if (!parsed) return "";
  const modifiers = LABEL_ORDER.filter(([modifier]) => parsed[modifier]).map(([, symbol]) => symbol);
  return modifiers.join("") + (KEY_LABELS[parsed.key] ?? parsed.key);
}

const PUNCTUATION_CODES: Record<string, string> = {
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
};

function keyFromCode(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  return PUNCTUATION_CODES[code] ?? null;
}

/** A single character that is neither printable ASCII nor a Latin letter. */
const isNonLatinChar = (key: string) => key.length === 1 && !/^[\x20-\x7e]$|^\p{Script=Latin}$/u.test(key);

/** ⌥ composes characters (⌥K is `˚`) and non-Latin layouts type other scripts, so those fall back to the
 *  physical key. Plain Latin characters keep `key`, so punctuation follows the user's layout (⌘- on a German
 *  keyboard stays `-`). */
function eventKey(event: KeyLike): string | null {
  const physical = event.code ? keyFromCode(event.code) : null;
  if (physical === null) return canonicalKey(event.key);
  const composed = event.altKey || event.key === "Dead" || event.key === "Unidentified" || isNonLatinChar(event.key);
  // ⇧ turns a digit or punctuation key into a symbol that differs by layout (and WebKit may report either);
  // with ⌘ or ⌃ it stays the key itself, as ⇧⌘1 does in browsers, so ⇧⌘. is `Mod+Shift+.`.
  const shiftedSymbol = event.shiftKey && (event.metaKey || event.ctrlKey) && !/^Key/.test(event.code ?? "");
  return composed || shiftedSymbol ? physical : canonicalKey(event.key);
}

/** The chord a key press stands for, for matching and for recording a shortcut; null while only modifiers
 *  are held. */
export function chordOfEvent(event: KeyLike): Chord | null {
  const key = eventKey(event);
  if (!key) return null;
  return { mod: event.metaKey, ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, key };
}

/** Whether a key press is exactly this binding: the same key and the same modifiers, no more. */
export function matchesBinding(event: KeyLike, binding: Chord | string | null | undefined): boolean {
  const wanted = typeof binding === "string" ? parseBinding(binding) : binding;
  const pressed = chordOfEvent(event);
  return !!wanted && !!pressed && formatBinding(wanted) === formatBinding(pressed);
}

/** A binding in the notation of `aria-keyshortcuts` (`Meta+Shift+K`); undefined for none or an unreadable one. */
export function ariaKeyShortcuts(binding: string | null | undefined): string | undefined {
  const chord = binding ? parseBinding(binding) : null;
  if (!chord) return undefined;
  const modifiers = [chord.ctrl && "Control", chord.alt && "Alt", chord.shift && "Shift", chord.mod && "Meta"].filter(Boolean);
  return [...modifiers, chord.key === "Space" ? "Space" : chord.key].join("+");
}
