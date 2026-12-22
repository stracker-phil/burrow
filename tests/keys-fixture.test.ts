import { describe, expect, it } from "vitest";
import fixture from "./fixtures/keys.json";
import { chordLabel, formatBinding, menuCanCarry, parseBinding } from "../ui/src/index";

// The same table is read by burrow-core's and burrow-tauri's key tests, so the page and Rust agree.
describe.each(fixture.bindings)("the binding $input", ({ input, stored, label, menu }) => {
  it("has the shared stored form", () => {
    const chord = parseBinding(input);
    expect(chord ? formatBinding(chord) : null).toBe(stored);
  });

  it("has the shared label", () => {
    expect(chordLabel(input)).toBe(label);
  });

  it("goes on a menu item exactly when Rust names it", () => {
    expect(menuCanCarry(input)).toBe(menu);
  });
});
