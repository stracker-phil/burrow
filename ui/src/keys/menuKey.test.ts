import { describe, expect, it } from "vitest";
import { menuCanCarry } from "../index";

describe("menuCanCarry", () => {
  it.each(["Mod+K", "Ctrl+Tab", "F2", "F24", "Mod+,", "Mod++", "Mod+Shift+Enter", "Mod+Alt+ArrowUp", "Ctrl+1"])("accepts %s", (binding) => {
    expect(menuCanCarry(binding)).toBe(true);
  });

  it.each([
    ["a letter without ⌘ or ⌃", "P"],
    ["a shifted letter without ⌘ or ⌃", "Shift+Y"],
    ["a letter with only ⌥", "Alt+K"],
    ["Backspace without ⌘ or ⌃", "Backspace"],
    ["a function key past F24", "F25"],
    ["a character the menu cannot name", "Mod+é"],
    ["text that names no key", "not a key"],
    ["an empty binding", ""],
  ])("refuses %s", (_case, binding) => {
    expect(menuCanCarry(binding)).toBe(false);
  });
});
