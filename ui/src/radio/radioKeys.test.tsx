import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { AccentSwatches, SegmentedControl } from "../index";

const BEDS = ["herbs", "roses", "tulips"] as const;
type Bed = (typeof BEDS)[number];

/** Every radio group of the package answers the arrow keys alike; two of them, each in its app's harness. */
const GROUPS = {
  SegmentedControl: function Beds() {
    const [bed, setBed] = useState<Bed>("roses");
    return <SegmentedControl label="Bed" options={BEDS} value={bed} onChange={setBed} />;
  },
  AccentSwatches: function Beds() {
    const [bed, setBed] = useState<string | null>("roses");
    return <AccentSwatches label="Bed" hues={BEDS} value={bed} onChange={setBed} />;
  },
};

const radios = () => within(screen.getByRole("radiogroup", { name: "Bed" })).getAllByRole("radio");
const chosen = () => radios().find((radio) => radio.getAttribute("aria-checked") === "true");
const named = (radio: HTMLElement | undefined) => radio?.getAttribute("aria-label") ?? radio?.textContent;

describe.each(Object.entries(GROUPS))("the arrow keys in %s", (_name, Group) => {
  async function focusChosen() {
    render(<Group />);
    await userEvent.tab();
    expect(named(chosen())).toBe("Roses");
  }

  it.each([
    ["ArrowDown", "Tulips"],
    ["ArrowRight", "Tulips"],
    ["ArrowUp", "Herbs"],
    ["ArrowLeft", "Herbs"],
  ])("%s focuses and chooses the radio beside the chosen one", async (key, expected) => {
    await focusChosen();

    await userEvent.keyboard(`{${key}}`);

    expect(named(chosen())).toBe(expected);
    expect(chosen()).toHaveFocus();
  });

  it.each([["metaKey"], ["ctrlKey"], ["altKey"]])("leave the choice with %s held", async (modifier) => {
    await focusChosen();

    fireEvent.keyDown(chosen()!, { key: "ArrowRight", [modifier]: true });

    expect(named(chosen())).toBe("Roses");
  });

  it("leave the choice on any other key", async () => {
    await focusChosen();

    await userEvent.keyboard("{Home}t");

    expect(named(chosen())).toBe("Roses");
  });

  it("is one Tab stop on the chosen radio", () => {
    render(<Group />);

    expect(radios().filter((radio) => radio.tabIndex === 0).map(named)).toEqual(["Roses"]);
  });
});
