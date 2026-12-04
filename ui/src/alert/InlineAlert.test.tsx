import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { InlineAlert } from "../index";

describe("InlineAlert", () => {
  it("shows the title and the detail in an alert", () => {
    render(<InlineAlert title="Couldn't load this week.">The calendar file is unreadable.</InlineAlert>);

    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Couldn't load this week.")).toBeInTheDocument();
    expect(within(alert).getByText("The calendar file is unreadable.")).toBeInTheDocument();
  });

  it("shows the title alone without a detail", () => {
    render(<InlineAlert title="Couldn't load this week." />);

    expect(screen.getByRole("alert")).toHaveTextContent(/^Couldn't load this week\.$/);
  });

  it("runs the action when its button is pressed", async () => {
    const run = vi.fn();
    render(<InlineAlert title="Couldn't load this week." action={{ label: "Try Again", run }} />);

    await userEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Try Again" }));

    expect(run).toHaveBeenCalled();
  });

  it("shows no button without an action", () => {
    render(<InlineAlert title="Couldn't load this week." />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
