import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Disclosure, EmptyState, HistoryButtons, registerPageCommands, Skeleton } from "../index";

describe("EmptyState", () => {
  it("shows its title, text and action", () => {
    render(
      <EmptyState title="No recipes yet" text="Add the first one to start a collection.">
        <button>New Recipe</button>
      </EmptyState>,
    );
    expect(screen.getByText("No recipes yet")).toBeInTheDocument();
    expect(screen.getByText("Add the first one to start a collection.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New Recipe" })).toBeInTheDocument();
  });

  it("shows only the title when that is all it has", () => {
    const { container } = render(<EmptyState title="Nothing matches" />);
    expect(container.textContent).toBe("Nothing matches");
  });
});

function Harness({ start = true }: { start?: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <Disclosure title="Ingredients" open={open} onToggle={setOpen} aside={<span>4</span>}>
      <p>Tomatoes</p>
    </Disclosure>
  );
}

describe("Skeleton", () => {
  it("tells VoiceOver it is loading, in the app's words", () => {
    const { rerender } = render(<Skeleton />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    rerender(<Skeleton label="Lädt…" />);
    expect(screen.getByRole("status")).toHaveTextContent("Lädt…");
  });

  it("draws one hidden bar per line", () => {
    render(<Skeleton lines={5} compact />);
    const bars = screen.getByRole("status").querySelectorAll("[aria-hidden='true']");
    expect(bars).toHaveLength(5);
  });
});

describe("Disclosure", () => {
  it("shows its body while open and folds it on a click of the head", async () => {
    render(<Harness />);
    const toggle = screen.getByRole("button", { name: "Ingredients" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Tomatoes")).toBeVisible();

    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Tomatoes")).not.toBeInTheDocument();
  });

  it("opens a folded section", async () => {
    render(<Harness start={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Ingredients" }));
    expect(screen.getByText("Tomatoes")).toBeVisible();
  });

  it("keeps the aside outside the toggle", () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Ingredients" })).not.toHaveTextContent("4");
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("names the section by its title", () => {
    render(<Harness />);
    expect(screen.getByRole("region", { name: "Ingredients" })).toBeInTheDocument();
  });
});

describe("HistoryButtons", () => {
  it("runs the back and forward commands", async () => {
    const back = vi.fn();
    const forward = vi.fn();
    act(() => {
      registerPageCommands([
        { id: "recipes.back", title: "Back", run: back },
        { id: "recipes.forward", title: "Forward", run: forward },
      ]);
    });
    render(<HistoryButtons back="recipes.back" forward="recipes.forward" canBack canForward />);

    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await userEvent.click(screen.getByRole("button", { name: "Forward" }));

    expect(back).toHaveBeenCalledTimes(1);
    expect(forward).toHaveBeenCalledTimes(1);
  });

  it("keeps a button in place, disabled, where there is nowhere to go", () => {
    render(<HistoryButtons back="recipes.back" forward="recipes.forward" canBack={false} canForward texts={{ back: "Zurück" }} />);
    expect(screen.getByRole("button", { name: "Zurück" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Forward" })).toBeEnabled();
  });

  it("names its commands for the tooltip's key", () => {
    render(<HistoryButtons back="recipes.back" forward="recipes.forward" canBack canForward />);
    expect(screen.getByRole("button", { name: "Back" })).toHaveAttribute("data-command", "recipes.back");
  });
});
