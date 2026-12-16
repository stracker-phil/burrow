import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TEXT_SIZES, TextSizeRow, type TextSizeName } from "../index";

describe("TextSizeRow", () => {
  it("offers Small, Medium and Large in a radio group named Text size", () => {
    render(<TextSizeRow value="medium" onChange={() => undefined} />);

    const group = screen.getByRole("radiogroup", { name: "Text size" });
    expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Small", "Medium", "Large"]);
  });

  it("checks the chosen size", () => {
    render(<TextSizeRow value="large" onChange={() => undefined} />);

    expect(screen.getByRole("radio", { name: "Large" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Small" })).not.toBeChecked();
  });

  it("checks none while the settings load", () => {
    render(<TextSizeRow value={null} onChange={() => undefined} />);

    for (const name of ["Small", "Medium", "Large"]) expect(screen.getByRole("radio", { name })).not.toBeChecked();
  });

  it.each([
    ["Small", "small"],
    ["Large", "large"],
  ])("hands the id of %s to onChange", async (name, id) => {
    const onChange = vi.fn();
    render(<TextSizeRow value="medium" onChange={onChange} />);

    await userEvent.click(screen.getByRole("radio", { name }));

    expect(onChange).toHaveBeenCalledWith(id);
  });

  it("offers the sizes it is given, named by the app", async () => {
    const onChange = vi.fn();
    render(<TextSizeRow value="cozy" sizes={[{ id: "compact" }, { id: "cozy" }, { id: "roomy" }]} names={{ compact: "Dense", cozy: "Cozy" }} onChange={onChange} />);

    expect(within(screen.getByRole("radiogroup", { name: "Text size" })).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Dense", "Cozy", "Roomy"]);

    await userEvent.click(screen.getByRole("radio", { name: "Dense" }));
    expect(onChange).toHaveBeenCalledWith("compact");
  });

  it("names the sizes by labels", async () => {
    const onChange = vi.fn();
    render(<TextSizeRow value="cozy" sizes={[{ id: "compact" }, { id: "cozy" }]} labels={{ compact: "Dense", cozy: "Cozy" }} onChange={onChange} />);

    expect(within(screen.getByRole("radiogroup", { name: "Text size" })).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Dense", "Cozy"]);

    await userEvent.click(screen.getByRole("radio", { name: "Dense" }));
    expect(onChange).toHaveBeenCalledWith("compact");
  });

  it("prefers labels to names when both are given", () => {
    render(<TextSizeRow<TextSizeName> value="medium" labels={{ small: "Klein" }} names={{ small: "Winzig", large: "Groß" }} onChange={() => undefined} />);

    expect(screen.getByRole("radio", { name: "Klein" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Winzig" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Groß" })).not.toBeInTheDocument();
  });

  it("names the row by the label prop, then by the app's texts", () => {
    const { rerender } = render(<TextSizeRow value="medium" label="Reading size" description="For lists and text" onChange={() => undefined} />);

    expect(screen.getByRole("radiogroup", { name: "Reading size" })).toBeInTheDocument();
    expect(screen.getByText("For lists and text")).toBeInTheDocument();

    rerender(<TextSizeRow value="medium" texts={{ textSize: "Schriftgröße" }} onChange={() => undefined} />);
    expect(screen.getByRole("radiogroup", { name: "Schriftgröße" })).toBeInTheDocument();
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
