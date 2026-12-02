import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { LaunchAtLoginRow, type LaunchAtLoginTexts } from "../index";

interface HarnessProps {
  initial?: boolean;
  disabled?: boolean;
  anchor?: string;
  texts?: Partial<LaunchAtLoginTexts>;
  onChange?: (on: boolean) => void;
}

function Harness({ initial = false, disabled, anchor, texts, onChange }: HarnessProps) {
  const [on, setOn] = useState(initial);
  return (
    <LaunchAtLoginRow
      appName="Notebook"
      checked={on}
      disabled={disabled}
      anchor={anchor}
      texts={texts}
      onChange={(next) => {
        setOn(next);
        onChange?.(next);
      }}
    />
  );
}

const toggle = () => screen.getByRole("switch", { name: "Launch at login" });

describe("LaunchAtLoginRow", () => {
  it("is a switch named Launch at login that shows the state it is given", () => {
    const { rerender } = render(<LaunchAtLoginRow appName="Notebook" checked={false} onChange={() => undefined} />);
    expect(toggle()).not.toBeChecked();

    rerender(<LaunchAtLoginRow appName="Notebook" checked onChange={() => undefined} />);
    expect(toggle()).toBeChecked();
  });

  it("names the app in the description", () => {
    render(<Harness />);

    expect(screen.getByText("Starts Notebook in the menu bar when you log in, without opening the window.")).toBeInTheDocument();
  });

  it("reports true, then false", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await userEvent.click(toggle());
    expect(onChange).toHaveBeenLastCalledWith(true);

    await userEvent.click(toggle());
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("is disabled with disabled", async () => {
    const onChange = vi.fn();
    render(<Harness disabled onChange={onChange} />);

    await userEvent.click(toggle());

    expect(toggle()).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("is anchored at launch-at-login unless the app names another", () => {
    const { container, rerender } = render(<Harness />);
    expect(container.querySelector('[data-anchor="launch-at-login"]')).toBeInTheDocument();

    rerender(<Harness anchor="login-item" />);
    expect(container.querySelector('[data-anchor="login-item"]')).toBeInTheDocument();
  });

  it("uses the texts the app passes", () => {
    render(<Harness texts={{ label: "Beim Anmelden starten", description: (app) => `${app} startet in der Menüleiste.` }} />);

    expect(screen.getByRole("switch", { name: "Beim Anmelden starten" })).toBeInTheDocument();
    expect(screen.getByText("Notebook startet in der Menüleiste.")).toBeInTheDocument();
  });
});
