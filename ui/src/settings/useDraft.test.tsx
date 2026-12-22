import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { useDraft, type DraftOptions } from "../index";

interface HarnessProps extends Partial<Pick<DraftOptions, "check" | "required">> {
  initial?: string;
  refuse?: string;
  onCommit?: (draft: string) => void;
}

/** A date field of an app's own: it saves what the hook commits, unless the app refuses it. */
function DateField({ initial = "2026-01-15", refuse, onCommit, ...options }: HarnessProps) {
  const [saved, setSaved] = useState(initial);
  const draft = useDraft({
    ...options,
    value: saved,
    onCommit: (next) => {
      onCommit?.(next);
      if (refuse) return refuse;
      setSaved(next);
    },
  });
  return (
    <>
      <input type="date" aria-label="Due" value={draft.text} onChange={draft.onChange} onBlur={draft.onBlur} onKeyDown={draft.onKeyDown} />
      {draft.error && <p role="alert">{draft.error}</p>}
      <p>Saved: {saved}</p>
      <button type="button">Elsewhere</button>
    </>
  );
}

const due = () => screen.getByLabelText("Due");

async function edit(value: string) {
  await userEvent.click(due());
  fireEvent.change(due(), { target: { value } });
}

describe("useDraft", () => {
  it("shows the saved value", () => {
    render(<DateField />);

    expect(due()).toHaveValue("2026-01-15");
  });

  it("shows an edit before it is saved and does not save it yet", async () => {
    render(<DateField />);

    await edit("2026-03-05");

    expect(due()).toHaveValue("2026-03-05");
    expect(screen.getByText("Saved: 2026-01-15")).toBeInTheDocument();
  });

  it("hands the draft to onCommit when the field loses the focus", async () => {
    const onCommit = vi.fn();
    render(<DateField onCommit={onCommit} />);
    await edit("2026-03-05");

    await userEvent.tab();

    expect(onCommit).toHaveBeenCalledWith("2026-03-05");
    expect(screen.getByText("Saved: 2026-03-05")).toBeInTheDocument();
  });

  it("hands the draft to onCommit on Return", async () => {
    const onCommit = vi.fn();
    render(<DateField onCommit={onCommit} />);
    await edit("2026-03-05");

    await userEvent.keyboard("{Enter}");

    expect(onCommit).toHaveBeenCalledWith("2026-03-05");
    expect(screen.getByText("Saved: 2026-03-05")).toBeInTheDocument();
  });

  it("does not hand over a draft equal to the saved value", async () => {
    const onCommit = vi.fn();
    render(<DateField onCommit={onCommit} />);
    await edit("2026-03-05");
    fireEvent.change(due(), { target: { value: "2026-01-15" } });

    await userEvent.tab();

    expect(onCommit).not.toHaveBeenCalled();
    expect(due()).toHaveValue("2026-01-15");
  });

  describe("when the app refuses the draft", () => {
    it("shows the message and keeps the draft", async () => {
      render(<DateField refuse="That day is taken" />);
      await edit("2026-03-05");

      await userEvent.keyboard("{Enter}");

      expect(screen.getByRole("alert")).toHaveTextContent("That day is taken");
      expect(due()).toHaveValue("2026-03-05");
      expect(screen.getByText("Saved: 2026-01-15")).toBeInTheDocument();
    });

    it("keeps the message after the field loses the focus", async () => {
      render(<DateField refuse="That day is taken" />);
      await edit("2026-03-05");

      await userEvent.tab();

      expect(screen.getByRole("alert")).toHaveTextContent("That day is taken");
      expect(due()).toHaveValue("2026-03-05");
    });

  });

  describe("when the app's save rejects", () => {
    function FailingField({ onCommit }: { onCommit: (draft: string) => Promise<void> }) {
      const draft = useDraft({ value: "Groceries", onCommit });
      return <input aria-label="Name" value={draft.text} onChange={draft.onChange} onBlur={draft.onBlur} onKeyDown={draft.onKeyDown} />;
    }

    it("hands the same draft over again on the next Return", async () => {
      const attempts: string[] = [];
      const onCommit = (draft: string) => {
        attempts.push(draft);
        return Promise.reject(new Error("Disk full"));
      };
      render(<FailingField onCommit={onCommit} />);
      const name = screen.getByLabelText("Name");
      await userEvent.click(name);
      fireEvent.change(name, { target: { value: "Errands" } });
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(attempts).toEqual(["Errands"]));

      await userEvent.keyboard("{Enter}");

      await waitFor(() => expect(attempts).toEqual(["Errands", "Errands"]));
      expect(name).toHaveValue("Errands");
    });
  });

  describe("Escape", () => {
    it("brings the saved value back", async () => {
      render(<DateField />);
      await edit("2026-03-05");

      await userEvent.keyboard("{Escape}");

      expect(due()).toHaveValue("2026-01-15");
    });

    it("brings the saved value back and clears a refusal", async () => {
      render(<DateField refuse="That day is taken" />);
      await edit("2026-03-05");
      await userEvent.keyboard("{Enter}");

      await userEvent.keyboard("{Escape}");

      expect(due()).toHaveValue("2026-01-15");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("does not hand the discarded draft over when the field loses the focus afterwards", async () => {
      const onCommit = vi.fn();
      render(<DateField onCommit={onCommit} />);
      await edit("2026-03-05");
      await userEvent.keyboard("{Escape}");

      await userEvent.tab();

      expect(onCommit).not.toHaveBeenCalled();
    });

    it("is left to the window while nothing was edited", async () => {
      const onWindowKey = vi.fn();
      render(
        <div onKeyDown={(event) => event.key === "Escape" && onWindowKey()}>
          <DateField />
        </div>,
      );
      await userEvent.click(due());

      await userEvent.keyboard("{Escape}");

      expect(onWindowKey).toHaveBeenCalled();
    });

    it("is kept from the window while a draft is restored", async () => {
      const onWindowKey = vi.fn();
      render(
        <div onKeyDown={(event) => event.key === "Escape" && onWindowKey()}>
          <DateField />
        </div>,
      );
      await edit("2026-03-05");

      await userEvent.keyboard("{Escape}");

      expect(onWindowKey).not.toHaveBeenCalled();
    });
  });

  describe("check", () => {
    const notInThePast = (draft: string) => (draft < "2026-01-01" ? "Pick a day this year" : null);

    it("shows its message without asking the app", async () => {
      const onCommit = vi.fn();
      render(<DateField check={notInThePast} onCommit={onCommit} />);
      await edit("2025-12-31");

      await userEvent.tab();

      expect(screen.getByRole("alert")).toHaveTextContent("Pick a day this year");
      expect(onCommit).not.toHaveBeenCalled();
    });

    it("lets a draft it accepts through", async () => {
      render(<DateField check={notInThePast} />);
      await edit("2026-02-01");

      await userEvent.tab();

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByText("Saved: 2026-02-01")).toBeInTheDocument();
    });
  });

  describe("required", () => {
    it("brings the saved value back for an empty draft", async () => {
      const onCommit = vi.fn();
      render(<DateField required onCommit={onCommit} />);
      await edit("");

      await userEvent.tab();

      expect(onCommit).not.toHaveBeenCalled();
      expect(due()).toHaveValue("2026-01-15");
    });

    it("hands an empty draft over without it", async () => {
      const onCommit = vi.fn();
      render(<DateField onCommit={onCommit} />);
      await edit("");

      await userEvent.tab();

      expect(onCommit).toHaveBeenCalledWith("");
    });
  });
  describe("when the field goes away", () => {
    it("commits a draft that was typed but not left", async () => {
      const onCommit = vi.fn();
      const { unmount } = render(<DateField onCommit={onCommit} />);
      await edit("2026-03-05");

      unmount();

      expect(onCommit).toHaveBeenCalledWith("2026-03-05");
    });

    it("drops a draft its check refuses", async () => {
      const onCommit = vi.fn();
      const { unmount } = render(<DateField check={() => "Pick a day this year"} onCommit={onCommit} />);
      await edit("2025-12-31");

      unmount();

      expect(onCommit).not.toHaveBeenCalled();
    });

    it("drops a draft the app already refused", async () => {
      const onCommit = vi.fn();
      const { unmount } = render(<DateField refuse="That day is taken" onCommit={onCommit} />);
      await edit("2026-03-05");
      await userEvent.keyboard("{Enter}");
      onCommit.mockClear();

      unmount();

      expect(onCommit).not.toHaveBeenCalled();
    });

    it("commits nothing for a field that was not edited", () => {
      const onCommit = vi.fn();
      const { unmount } = render(<DateField onCommit={onCommit} />);

      unmount();

      expect(onCommit).not.toHaveBeenCalled();
    });
  });

  describe("a save that answers later", () => {
    /** A name field whose save waits for the test to answer it. */
    function SlowField({ initial = "ab", onCommit, normalize = (draft: string) => draft }: { initial?: string; onCommit?: (draft: string) => void; normalize?: (draft: string) => string }) {
      const [saved, setSaved] = useState(initial);
      const draft = useDraft({
        value: saved,
        onCommit: (next) => {
          onCommit?.(next);
          return new Promise<void>((resolve) => {
            answers.push(() => {
              setSaved(normalize(next));
              resolve();
            });
          });
        },
      });
      return (
        <>
          <input aria-label="Name" value={draft.text} onChange={draft.onChange} onBlur={draft.onBlur} onKeyDown={draft.onKeyDown} />
          <p>Saved: {saved}</p>
        </>
      );
    }
    let answers: (() => void)[] = [];
    const name = () => screen.getByLabelText("Name");
    const type = (value: string) => fireEvent.change(name(), { target: { value } });
    const answer = (index: number) => act(async () => answers[index]());

    it("shows the saved spelling on blur once the app trimmed the draft to the old value", async () => {
      answers = [];
      render(<SlowField initial="Errands" normalize={(draft) => draft.trim()} />);
      await userEvent.click(name());
      type("Errands ");
      await userEvent.keyboard("{Enter}");

      await answer(0);
      await userEvent.tab();

      expect(name()).toHaveValue("Errands");
    });

    it("saves the old value typed back while the first save is under way", async () => {
      answers = [];
      const onCommit = vi.fn();
      render(<SlowField onCommit={onCommit} />);
      await userEvent.click(name());
      type("abc");
      await userEvent.keyboard("{Enter}");
      type("ab");

      await userEvent.keyboard("{Enter}");
      await answer(0);
      await answer(1);

      expect(onCommit).toHaveBeenLastCalledWith("ab");
      expect(screen.getByText("Saved: ab")).toBeInTheDocument();
      expect(name()).toHaveValue("ab");
    });

    it("does not send a draft again that is back to the one under way", async () => {
      answers = [];
      const onCommit = vi.fn();
      render(<SlowField onCommit={onCommit} />);
      await userEvent.click(name());
      type("abc");
      await userEvent.keyboard("{Enter}");
      type("abcd");
      type("abc");

      await userEvent.tab();
      await answer(0);

      expect(onCommit.mock.calls).toEqual([["abc"]]);
      expect(name()).toHaveValue("abc");
    });

    it("shows the draft under way after Escape, not the value it replaces", async () => {
      answers = [];
      render(<SlowField />);
      await userEvent.click(name());
      type("abc");
      await userEvent.keyboard("{Enter}");
      type("abcd");

      await userEvent.keyboard("{Escape}");

      expect(name()).toHaveValue("abc");
      await answer(0);
      expect(name()).toHaveValue("abc");
    });
  });
});
