import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KeyCaps } from "../index";

const capsOf = (name: string) => Array.from(screen.getByRole("img", { name }).children).map((cap) => cap.textContent);

describe("KeyCaps", () => {
  it("shows one cap per modifier and one for the key", () => {
    render(<KeyCaps binding="Mod+Shift+K" />);

    expect(capsOf("⇧⌘K")).toEqual(["⇧", "⌘", "K"]);
  });

  it("orders the modifiers as macOS does, whatever order the binding names them in", () => {
    render(<KeyCaps binding="Shift+Mod+Alt+Ctrl+J" />);

    expect(capsOf("⌃⌥⇧⌘J")).toEqual(["⌃", "⌥", "⇧", "⌘", "J"]);
  });

  it("shows a key without modifiers as one cap", () => {
    render(<KeyCaps binding="F5" />);

    expect(capsOf("F5")).toEqual(["F5"]);
  });

  it("shows a named key by its symbol", () => {
    render(<KeyCaps binding="Alt+Enter" />);

    expect(capsOf("⌥↩")).toEqual(["⌥", "↩"]);
  });

  it("reads a Tauri accelerator the same way", () => {
    render(<KeyCaps binding="CmdOrCtrl+Shift+K" />);

    expect(capsOf("⇧⌘K")).toEqual(["⇧", "⌘", "K"]);
  });

  it("reads out the whole shortcut as one label", () => {
    render(<KeyCaps binding="Mod+K" />);

    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "⌘K" })).toBeInTheDocument();
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["an empty binding", ""],
    ["a binding without a key", "Mod+Shift"],
  ])("renders nothing for %s", (_name, binding) => {
    const { container } = render(<KeyCaps binding={binding} />);

    expect(container).toBeEmptyDOMElement();
  });
});
