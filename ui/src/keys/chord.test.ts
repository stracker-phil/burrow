import { describe, expect, it } from "vitest";
import { ariaKeyShortcuts, chordLabel,chordOfEvent, formatBinding, matchesBinding, parseBinding, type Chord, type KeyLike } from "../index";

const chord = (key: string, modifiers: Partial<Omit<Chord, "key">> = {}): Chord => ({
  mod: false,
  ctrl: false,
  alt: false,
  shift: false,
  ...modifiers,
  key,
});

const press = (key: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

describe("parseBinding", () => {
  it("reads modifiers and the key of a stored binding", () => {
    expect(parseBinding("Mod+Shift+K")).toEqual(chord("K", { mod: true, shift: true }));
  });

  it.each(["cmd+k", "Meta+K", "CmdOrCtrl+K", "Command+K"])("reads %s as Mod+K", (binding) => {
    expect(parseBinding(binding)).toEqual(chord("K", { mod: true }));
  });

  it("reads Option as Alt and Control as Ctrl", () => {
    expect(parseBinding("Option+K")).toEqual(chord("K", { alt: true }));
    expect(parseBinding("Control+K")).toEqual(chord("K", { ctrl: true }));
  });

  it("reads Opt as Alt", () => {
    expect(parseBinding("Opt+K")).toEqual(chord("K", { alt: true }));
  });

  it.each([
    ["Shift++", "+", { shift: true }],
    ["Mod+Shift++", "=", { mod: true, shift: true }],
    ["+", "+", {}],
    ["Mod+\\", "\\", { mod: true }],
  ])("reads the key of %s", (binding, key, modifiers) => {
    expect(parseBinding(binding)).toEqual(chord(key, modifiers));
  });

  it.each([
    ["Mod+Up", "Mod+ArrowUp"],
    ["Return", "Enter"],
    ["Esc", "Escape"],
    ["escape", "Escape"],
    ["space", "Space"],
    ["f5", "F5"],
    ["Mod+BracketLeft", "Mod+["],
  ])("reads %s as %s", (binding, normal) => {
    expect(formatBinding(parseBinding(binding)!)).toBe(normal);
  });

  it.each([
    ["Comma", ","],
    ["Period", "."],
    ["Slash", "/"],
    ["Semicolon", ";"],
    ["Quote", "'"],
    ["Minus", "-"],
    ["Equal", "="],
    ["Backquote", "`"],
  ])("reads the accelerator name %s as the key %s", (name, key) => {
    expect(parseBinding(`CmdOrCtrl+${name}`)).toEqual(chord(key, { mod: true }));
    expect(parseBinding(`CmdOrCtrl+${name.toLowerCase()}`)).toEqual(chord(key, { mod: true }));
    expect(formatBinding(parseBinding(`CmdOrCtrl+${name}`)!)).toBe(`Mod+${key}`);
  });

  it.each(["", "Mod", "Mod+", "Mod+Shift", "Mod+K+J", "Dead"])("returns null for %j", (binding) => {
    expect(parseBinding(binding)).toBeNull();
  });

  it("accepts a repeated modifier", () => {
    expect(parseBinding("Mod+Mod+K")).toEqual(chord("K", { mod: true }));
  });

  it("trims spaces around the parts", () => {
    expect(parseBinding(" Mod + K ")).toEqual(chord("K", { mod: true }));
  });
});

describe("formatBinding", () => {
  it("writes the modifiers in the stored order whatever order they were read in", () => {
    expect(formatBinding(parseBinding("shift+mod+k")!)).toBe("Mod+Shift+K");
  });

  it("writes all four modifiers as Mod+Ctrl+Alt+Shift", () => {
    expect(formatBinding(parseBinding("Shift+Alt+Ctrl+Mod+X")!)).toBe("Mod+Ctrl+Alt+Shift+X");
  });

  it.each(["Mod+Shift+K", "Mod+Ctrl+Alt+Shift+X", "Alt+Enter", "Mod+ArrowUp", "Shift++", "Mod+Space", "F5"])(
    "keeps %s unchanged when read and written again",
    (binding) => {
      expect(formatBinding(parseBinding(binding)!)).toBe(binding);
    },
  );
});

describe("chordLabel", () => {
  it.each([
    ["Mod+Shift+K", "⇧⌘K"],
    ["Mod+Ctrl+Alt+Shift+X", "⌃⌥⇧⌘X"],
    ["Mod+K", "⌘K"],
    ["K", "K"],
    ["Alt+Enter", "⌥↩"],
    ["Escape", "⎋"],
    ["Tab", "⇥"],
    ["Backspace", "⌫"],
    ["Delete", "⌦"],
    ["Mod+ArrowUp", "⌘↑"],
    ["Mod+ArrowDown", "⌘↓"],
    ["Mod+ArrowLeft", "⌘←"],
    ["Mod+ArrowRight", "⌘→"],
    ["Mod+Space", "⌘Space"],
    ["CmdOrCtrl+Shift+R", "⇧⌘R"],
    ["CmdOrCtrl+Comma", "⌘,"],
  ])("writes %s as %s", (binding, label) => {
    expect(chordLabel(binding)).toBe(label);
  });

  it("gives a chord object the same label as its string", () => {
    expect(chordLabel(chord("K", { mod: true, shift: true }))).toBe(chordLabel("Mod+Shift+K"));
  });

  it.each([null, undefined, "", "Mod+"])("is empty for %j", (value) => {
    expect(chordLabel(value)).toBe("");
  });
});

describe("chordOfEvent", () => {
  it("reads a letter with a modifier", () => {
    expect(chordOfEvent(press("k", { metaKey: true }))).toEqual(chord("K", { mod: true }));
  });

  it("reads the space bar as Space", () => {
    expect(chordOfEvent(press(" "))).toEqual(chord("Space"));
  });

  it.each(["Meta", "Shift", "Control", "Alt", "Dead", "Unidentified"])("returns null for a bare %s", (key) => {
    expect(chordOfEvent(press(key))).toBeNull();
  });

  it("passes named keys through, with or without a physical code", () => {
    expect(chordOfEvent(press("ArrowUp", { code: "ArrowUp" }))).toEqual(chord("ArrowUp"));
    expect(chordOfEvent(press("Enter"))).toEqual(chord("Enter"));
  });

  describe("with Option held", () => {
    it("falls back to the physical key for a composed character", () => {
      expect(chordOfEvent(press("˚", { code: "KeyK", altKey: true }))).toEqual(chord("K", { alt: true }));
    });

    it("falls back to the physical key for a dead key", () => {
      expect(chordOfEvent(press("Dead", { code: "KeyN", altKey: true }))).toEqual(chord("N", { alt: true }));
    });
  });

  describe("on other layouts", () => {
    it("falls back to the physical key for a non-Latin character", () => {
      expect(chordOfEvent(press("л", { code: "KeyK", metaKey: true }))).toEqual(chord("K", { mod: true }));
    });

    it("keeps an accented Latin letter", () => {
      expect(chordOfEvent(press("ö", { code: "Semicolon" }))).toEqual(chord("Ö"));
    });

    it("keeps punctuation the layout types", () => {
      expect(chordOfEvent(press("-", { code: "Slash", metaKey: true }))).toEqual(chord("-", { mod: true }));
      expect(chordOfEvent(press("?", { code: "Slash", shiftKey: true }))).toEqual(chord("?", { shift: true }));
    });
  });

  describe("with Shift on a digit", () => {
    it.each([
      ["metaKey", { mod: true }],
      ["ctrlKey", { ctrl: true }],
    ] as const)("reads the digit when %s is held too", (modifierKey, modifier) => {
      expect(chordOfEvent(press("!", { code: "Digit1", shiftKey: true, [modifierKey]: true }))).toEqual(
        chord("1", { shift: true, ...modifier }),
      );
    });

    it("keeps the typed symbol without ⌘ or ⌃", () => {
      expect(chordOfEvent(press("!", { code: "Digit1", shiftKey: true }))).toEqual(chord("!", { shift: true }));
    });
  });

  describe("with Shift on punctuation", () => {
    // WebKit may report the shifted character or the key's own one; both read as the physical key.
    it.each([
      [">", "Period", "."],
      [".", "Period", "."],
      ["{", "BracketLeft", "["],
      ["[", "BracketLeft", "["],
      ["?", "Slash", "/"],
      ["+", "Equal", "="],
    ])("reads %s on %s as %s while ⌘ is held", (key, code, expected) => {
      expect(chordOfEvent(press(key, { code, shiftKey: true, metaKey: true }))).toEqual(chord(expected, { mod: true, shift: true }));
    });

    it("reads the physical key while ⌃ is held", () => {
      expect(chordOfEvent(press("}", { code: "BracketRight", shiftKey: true, ctrlKey: true }))).toEqual(chord("]", { ctrl: true, shift: true }));
    });

    it("reads the key at its US position on another layout", () => {
      expect(chordOfEvent(press(":", { code: "Period", shiftKey: true, metaKey: true }))).toEqual(chord(".", { mod: true, shift: true }));
    });

    it("keeps the typed symbol without ⌘ or ⌃", () => {
      expect(chordOfEvent(press(">", { code: "Period", shiftKey: true }))).toEqual(chord(">", { shift: true }));
    });

    it("keeps the layout's character without Shift", () => {
      expect(chordOfEvent(press("-", { code: "Slash", metaKey: true }))).toEqual(chord("-", { mod: true }));
    });
  });
});

describe("ariaKeyShortcuts", () => {
  it.each([
    ["Mod+Shift+K", "Shift+Meta+K"],
    ["Ctrl+Alt+F5", "Control+Alt+F5"],
    ["Mod+Backspace", "Meta+Backspace"],
    ["Mod+Space", "Meta+Space"],
  ])("writes %s as %s", (binding, expected) => {
    expect(ariaKeyShortcuts(binding)).toBe(expected);
  });

  it.each([null, undefined, "", "Mod+", "Dead"])("gives nothing for %j", (binding) => {
    expect(ariaKeyShortcuts(binding)).toBeUndefined();
  });
});

describe("matchesBinding", () => {
  const commandShiftK = press("K", { metaKey: true, shiftKey: true });

  it.each(["Mod+Shift+K", "shift+cmd+k", chord("K", { mod: true, shift: true })])("matches %j", (binding) => {
    expect(matchesBinding(commandShiftK, binding)).toBe(true);
  });

  it("does not match a binding with other modifiers or another key", () => {
    expect(matchesBinding(commandShiftK, "Mod+K")).toBe(false);
    expect(matchesBinding(commandShiftK, "Mod+Shift+J")).toBe(false);
  });

  it("matches ⇧⌘1 typed as ! against Mod+Shift+1", () => {
    const event = press("!", { code: "Digit1", metaKey: true, shiftKey: true });
    expect(matchesBinding(event, "Mod+Shift+1")).toBe(true);
  });

  it.each(["Mod+Shift+.", "Mod+Shift+>", "CmdOrCtrl+Shift+Period"])("matches ⇧⌘. typed as > against %s", (binding) => {
    expect(matchesBinding(press(">", { code: "Period", metaKey: true, shiftKey: true }), binding)).toBe(true);
  });

  it("matches ⇧⌘[ reported as [ against Mod+Shift+{", () => {
    expect(matchesBinding(press("[", { code: "BracketLeft", metaKey: true, shiftKey: true }), "Mod+Shift+{")).toBe(true);
  });

  it("matches a punctuation key written as its accelerator name", () => {
    const event = press(",", { code: "Comma", metaKey: true });
    expect(matchesBinding(event, "CmdOrCtrl+Comma")).toBe(true);
  });

  it.each([null, undefined, "", "Mod+", "Dead"])("does not match %j", (binding) => {
    expect(matchesBinding(commandShiftK, binding)).toBe(false);
  });

  it("does not match while only modifiers are held", () => {
    expect(matchesBinding(press("Meta", { metaKey: true }), "Mod+Meta")).toBe(false);
    expect(matchesBinding(press("Shift", { shiftKey: true }), chord("Shift", { shift: true }))).toBe(false);
  });
});
