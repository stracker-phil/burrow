import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { SearchField, type SearchFieldProps } from "../index";

function Harness(props: Partial<SearchFieldProps> & { start?: string; onWindowKey?: (key: string) => void }) {
  const [value, setValue] = useState(props.start ?? "");
  return (
    <div onKeyDown={(event) => props.onWindowKey?.(event.key)}>
      <SearchField value={value} onChange={setValue} label="Filter recipes" {...props} />
    </div>
  );
}

const field = () => screen.getByRole("searchbox", { name: "Filter recipes" });

describe("SearchField", () => {
  it("is a search field named and labelled by its label", () => {
    render(<Harness />);
    expect(field()).toHaveAttribute("placeholder", "Filter recipes");
  });

  it("shows its own placeholder when given one", () => {
    render(<Harness placeholder="Name or tag" />);
    expect(field()).toHaveAttribute("placeholder", "Name or tag");
  });

  it("reports what is typed", async () => {
    render(<Harness />);
    await userEvent.type(field(), "soup");
    expect(field()).toHaveValue("soup");
  });

  it("clears on the first Escape without passing it on, and passes the next one to the window", async () => {
    const onWindowKey = vi.fn();
    render(<Harness start="soup" onWindowKey={onWindowKey} />);
    await userEvent.click(field());

    await userEvent.keyboard("{Escape}");
    expect(field()).toHaveValue("");
    expect(onWindowKey).not.toHaveBeenCalledWith("Escape");

    await userEvent.keyboard("{Escape}");
    expect(onWindowKey).toHaveBeenCalledWith("Escape");
  });

  it("hands Return and ⇧Return to onEnter with the text", async () => {
    const onEnter = vi.fn();
    render(<Harness start="soup" onEnter={onEnter} />);
    await userEvent.click(field());

    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");

    expect(onEnter.mock.calls).toEqual([
      ["soup", false],
      ["soup", true],
    ]);
  });

  it("shows a status at its end", () => {
    render(<Harness status="3 of 12" />);
    expect(screen.getByText("3 of 12")).toBeInTheDocument();
  });

  it("takes an icon of its own, or none", () => {
    const { container, rerender } = render(<SearchField value="" onChange={() => {}} label="Filter recipes" icon={<span data-testid="own-icon" />} />);
    expect(screen.getByTestId("own-icon")).toBeInTheDocument();
    rerender(<SearchField value="" onChange={() => {}} label="Filter recipes" icon={null} />);
    expect(container.querySelector("svg")).toBeNull();
  });
});
