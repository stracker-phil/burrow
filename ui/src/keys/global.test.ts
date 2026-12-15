import { describe, expect, it } from "vitest";
import { acceptsGlobal, findTakenShortcut, parseBinding, SYSTEM_SHORTCUTS, type TakenShortcut } from "../index";

function accepts(binding: string): boolean {
  const chord = parseBinding(binding);
  if (!chord) throw new Error(`${binding} does not parse`);
  return acceptsGlobal(chord);
}

describe("acceptsGlobal", () => {
  it.each(["Mod+K", "Alt+K", "Ctrl+K", "Mod+Shift+K", "Mod+7", "Mod+,", "Mod+/", "Alt+Space", "Ctrl+Enter", "Mod+ArrowUp", "Mod+Tab"])(
    "accepts %s, which carries ⌘, ⌃ or ⌥",
    (binding) => {
      expect(accepts(binding)).toBe(true);
    },
  );

  it.each(["K", "Shift+K", "7", "Shift+7", "Space", "Shift+Enter"])("refuses %s, which has none of ⌘, ⌃ and ⌥", (binding) => {
    expect(accepts(binding)).toBe(false);
  });

  it.each(["F5", "F12", "Shift+F5", "Mod+F5"])("accepts the function key chord %s", (binding) => {
    expect(accepts(binding)).toBe(true);
  });

  it.each(["Mod+Escape", "Mod+Home", "Mod+PageUp", "Escape"])("refuses %s, whose key is not offered for global shortcuts", (binding) => {
    expect(accepts(binding)).toBe(false);
  });
});

describe("findTakenShortcut", () => {
  it("finds Spotlight for the stored spelling Mod+Space", () => {
    expect(findTakenShortcut("Mod+Space", SYSTEM_SHORTCUTS)?.label).toBe("Spotlight");
  });

  it("finds Spotlight for another spelling of the same key", () => {
    expect(findTakenShortcut("cmd+space", SYSTEM_SHORTCUTS)?.label).toBe("Spotlight");
  });

  it("finds the screenshot key in a different modifier order", () => {
    expect(findTakenShortcut("shift+cmd+3", SYSTEM_SHORTCUTS)?.label).toBe("Screenshot");
  });

  it("returns the entry with its stored binding", () => {
    expect(findTakenShortcut("cmd+space", SYSTEM_SHORTCUTS)).toEqual({ binding: "Mod+Space", label: "Spotlight" });
  });

  it("does not confuse a chord with the same key and fewer modifiers", () => {
    expect(findTakenShortcut("Mod+Shift+Space", SYSTEM_SHORTCUTS)).toBeUndefined();
  });

  it("returns undefined for a free key", () => {
    expect(findTakenShortcut("Mod+Shift+K", SYSTEM_SHORTCUTS)).toBeUndefined();
  });

  it.each([null, undefined, "", "Mod+"])("returns undefined for %j", (binding) => {
    expect(findTakenShortcut(binding, SYSTEM_SHORTCUTS)).toBeUndefined();
  });

  it("searches the list it is given", () => {
    const own: TakenShortcut[] = [{ binding: "Mod+Alt+J", label: "Jump to inbox" }];
    expect(findTakenShortcut("alt+cmd+j", own)?.label).toBe("Jump to inbox");
    expect(findTakenShortcut("Mod+Space", own)).toBeUndefined();
  });
});

describe("SYSTEM_SHORTCUTS", () => {
  it.each(SYSTEM_SHORTCUTS.map((entry) => [entry.label, entry.binding]))("binds %s to a binding that parses (%s)", (_label, binding) => {
    expect(parseBinding(binding)).not.toBeNull();
  });

  it("gives every shortcut its own label", () => {
    const labels = SYSTEM_SHORTCUTS.map((entry) => entry.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("gives every shortcut its own key", () => {
    for (const entry of SYSTEM_SHORTCUTS) {
      expect(findTakenShortcut(entry.binding, SYSTEM_SHORTCUTS)).toBe(entry);
    }
  });
});
