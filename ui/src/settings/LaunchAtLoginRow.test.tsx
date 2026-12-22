import { act, render, screen, waitFor } from "@testing-library/react";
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

  it("is off while the app has no answer from macOS yet", () => {
    render(<LaunchAtLoginRow appName="Notebook" checked={undefined} onChange={() => undefined} />);
    expect(toggle()).not.toBeChecked();
  });

  describe("with an onChange that returns a promise", () => {
    function deferred() {
      let settle: { resolve: (now: boolean | null) => void; reject: (error: unknown) => void } = { resolve: () => undefined, reject: () => undefined };
      const promise = new Promise<boolean | null>((resolve, reject) => (settle = { resolve, reject }));
      return { promise, ...settle };
    }

    it("shows the asked state at once and keeps it when the app confirms it", async () => {
      const answer = deferred();
      render(<LaunchAtLoginRow appName="Notebook" checked={false} onChange={() => answer.promise} />);

      await userEvent.click(toggle());
      expect(toggle()).toBeChecked();

      await act(async () => answer.resolve(true));
      expect(toggle()).toBeChecked();
    });

    it("shows the state the app reports when it differs from the asked one", async () => {
      render(<LaunchAtLoginRow appName="Notebook" checked={false} onChange={() => Promise.resolve(false)} />);

      await userEvent.click(toggle());

      await waitFor(() => expect(toggle()).not.toBeChecked());
    });

    it("goes back to where it was when the change fails or reports nothing", async () => {
      const failed = deferred();
      const { rerender } = render(<LaunchAtLoginRow appName="Notebook" checked onChange={() => failed.promise} />);
      await userEvent.click(toggle());
      expect(toggle()).not.toBeChecked();
      await act(async () => failed.reject(new Error("Permission denied")));
      expect(toggle()).toBeChecked();

      rerender(<LaunchAtLoginRow appName="Notebook" checked onChange={() => Promise.resolve(null)} />);
      await userEvent.click(toggle());
      await waitFor(() => expect(toggle()).toBeChecked());
    });

    it("follows a new answer from macOS over what it showed", async () => {
      const { rerender } = render(<LaunchAtLoginRow appName="Notebook" checked={false} onChange={() => Promise.resolve(true)} />);
      await userEvent.click(toggle());
      await waitFor(() => expect(toggle()).toBeChecked());

      rerender(<LaunchAtLoginRow appName="Notebook" checked={undefined} onChange={() => Promise.resolve(true)} />);
      rerender(<LaunchAtLoginRow appName="Notebook" checked={false} onChange={() => Promise.resolve(true)} />);
      expect(toggle()).not.toBeChecked();
    });
  });
});
