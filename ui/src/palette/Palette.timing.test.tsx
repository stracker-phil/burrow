import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Palette, resetOverlays, type PaletteRow, type PaletteSection } from "../index";

afterEach(() => {
  resetOverlays();
});

const ROWS = 2000;

/** Ten sections of 200 file rows each, a few of them options. */
const SECTIONS: PaletteSection[] = Array.from({ length: 10 }, (_, section) => ({
  caption: `Folder ${section}`,
  rows: Array.from({ length: ROWS / 10 }, (_, at): PaletteRow => {
    const n = section * (ROWS / 10) + at;
    return { id: `file-${n}`, title: `Notes ${n}.md`, detail: `folder-${section}/notes-${n}.md`, keys: n < 9 ? `⌘${n + 1}` : undefined };
  }),
}));

function LongPalette() {
  const [query, setQuery] = useState("");
  return <Palette query={query} sections={SECTIONS} onQueryChange={setQuery} onRun={() => {}} onClose={() => {}} />;
}

const highlighted = () => screen.getByRole("option", { selected: true }).getAttribute("aria-label") ?? screen.getByRole("option", { selected: true }).textContent;

describe("Palette with 2,000 rows", () => {
  it("moves the highlight 100 rows down by key within a bound", () => {
    render(<LongPalette />);
    const field = screen.getByRole("combobox");
    const started = performance.now();

    for (let press = 0; press < 100; press++) fireEvent.keyDown(field, { key: "ArrowDown" });

    const elapsed = performance.now() - started;
    expect(highlighted()).toContain("Notes 100.md");
    expect(field).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { selected: true }).id);
    // About 1.3 s on an idle Mac; the bound leaves room for the full suite's load and still fails a
    // quadratic render.
    expect(elapsed).toBeLessThan(8000);
  });
});
