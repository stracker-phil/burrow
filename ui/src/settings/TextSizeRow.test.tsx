import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TEXT_SIZES, TextSizeRow } from "../index";

describe("TextSizeRow", () => {
  it("offers Small, Medium and Large in a group named Text size", () => {
    render(<TextSizeRow value="medium" onChange={() => undefined} />);

    const group = screen.getByRole("group", { name: "Text size" });
    expect(within(group).getAllByRole("button").map((button) => button.textContent)).toEqual(["Small", "Medium", "Large"]);
  });

  it("presses the chosen size", () => {
    render(<TextSizeRow value="large" onChange={() => undefined} />);

    expect(screen.getByRole("button", { name: "Large" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Small" })).toHaveAttribute("aria-pressed", "false");
  });

  it("presses none while the settings load", () => {
    render(<TextSizeRow value={null} onChange={() => undefined} />);

    for (const name of ["Small", "Medium", "Large"]) expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
  });

  it.each([
    ["Small", "small"],
    ["Large", "large"],
  ])("hands the id of %s to onChange", async (name, id) => {
    const onChange = vi.fn();
    render(<TextSizeRow value="medium" onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name }));

    expect(onChange).toHaveBeenCalledWith(id);
  });

  it("offers the sizes it is given, named by the app", async () => {
    const onChange = vi.fn();
    render(<TextSizeRow value="cozy" sizes={[{ id: "compact" }, { id: "cozy" }, { id: "roomy" }]} names={{ compact: "Dense", cozy: "Cozy" }} onChange={onChange} />);

    expect(within(screen.getByRole("group", { name: "Text size" })).getAllByRole("button").map((button) => button.textContent)).toEqual(["Dense", "Cozy", "Roomy"]);

    await userEvent.click(screen.getByRole("button", { name: "Dense" }));
    expect(onChange).toHaveBeenCalledWith("compact");
  });

  it("names the row by the label prop, then by the app's texts", () => {
    const { rerender } = render(<TextSizeRow value="medium" label="Reading size" description="For lists and text" onChange={() => undefined} />);

    expect(screen.getByRole("group", { name: "Reading size" })).toBeInTheDocument();
    expect(screen.getByText("For lists and text")).toBeInTheDocument();

    rerender(<TextSizeRow value="medium" texts={{ textSize: "Schriftgröße" }} onChange={() => undefined} />);
    expect(screen.getByRole("group", { name: "Schriftgröße" })).toBeInTheDocument();
  });

  it("carries the anchor", () => {
    const { container } = render(<TextSizeRow value="medium" anchor="text-size" onChange={() => undefined} />);

    expect(container.querySelector('[data-anchor="text-size"]')).toBeInTheDocument();
  });
});

describe("TEXT_SIZES", () => {
  it("holds small 12/11, medium 13/12 and large 15/14", () => {
    expect(TEXT_SIZES).toEqual([
      { id: "small", ui: 12, data: 11 },
      { id: "medium", ui: 13, data: 12 },
      { id: "large", ui: 15, data: 14 },
    ]);
  });
});
