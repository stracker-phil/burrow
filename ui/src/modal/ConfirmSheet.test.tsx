import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmHost, ConfirmSheet, askedConfirmation, confirm, resetConfirm, resetOverlays, type Question } from "../index";

const question: Question = { title: "Delete the note “Ideas”?", text: "It cannot be restored.", action: "Delete Note" };

afterEach(() => {
  act(() => resetConfirm());
  resetOverlays();
});

function ask(next: Question = question) {
  let answer!: Promise<boolean>;
  act(() => {
    answer = confirm(next);
  });
  return answer;
}

describe("ConfirmSheet", () => {
  function renderSheet(props: { dismissOnScrim?: boolean } = {}) {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmSheet {...question} {...props} onCancel={onCancel} onConfirm={onConfirm} />);
    return { onCancel, onConfirm };
  }

  it("shows the title and text as an alert dialog", () => {
    renderSheet();

    const dialog = screen.getByRole("alertdialog", { name: question.title });
    expect(dialog).toHaveAccessibleDescription(question.text);
    expect(screen.getByRole("button", { name: "Delete Note" })).toBeInTheDocument();
  });

  it("puts the data attributes it is given on the sheet, with its buttons inside", () => {
    render(<ConfirmSheet {...question} attributes={{ "data-sheet": "delete-note" }} onCancel={() => {}} onConfirm={() => {}} />);

    const sheet = screen.getByRole("alertdialog");
    expect(sheet).toHaveAttribute("data-sheet", "delete-note");
    expect(within(sheet).getByRole("button", { name: "Delete Note" })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("cancels from the Cancel button", async () => {
    const { onCancel, onConfirm } = renderSheet();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("cancels on Escape", async () => {
    const { onCancel, onConfirm } = renderSheet();

    await userEvent.keyboard("{Escape}");

    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("confirms from the action button", async () => {
    const { onCancel, onConfirm } = renderSheet();

    await userEvent.click(screen.getByRole("button", { name: "Delete Note" }));

    expect(onConfirm).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels when the scrim is pressed with dismissOnScrim", async () => {
    const { onCancel, onConfirm } = renderSheet({ dismissOnScrim: true });

    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("alertdialog").parentElement! });

    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("stays open when the scrim is pressed with dismissOnScrim off", async () => {
    const onCancel = vi.fn();
    render(<ConfirmSheet {...question} onCancel={onCancel} onConfirm={() => {}} dismissOnScrim={false} />);

    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("alertdialog").parentElement! });

    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("labels the cancel button with the cancel prop instead of Cancel", () => {
    render(<ConfirmSheet {...question} cancel="Keep Editing" onCancel={() => {}} onConfirm={() => {}} />);

    expect(screen.getByRole("button", { name: "Keep Editing" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });

  it("puts the focus on Cancel by default, so Return cancels", async () => {
    const { onCancel, onConfirm } = renderSheet();

    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("puts the focus on the action button with defaultButton action, so Return confirms", async () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmSheet {...question} defaultButton="action" onCancel={onCancel} onConfirm={onConfirm} />);

    expect(screen.getByRole("button", { name: "Delete Note" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    expect(onConfirm).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("lists the items under the text", () => {
    render(<ConfirmSheet {...question} items={["Ideas", "Plans", "Travel"]} onCancel={() => {}} onConfirm={() => {}} />);

    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["Ideas", "Plans", "Travel"]);
  });

  it("shows no list without items", () => {
    render(<ConfirmSheet {...question} items={[]} onCancel={() => {}} onConfirm={() => {}} />);

    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("renames Cancel with the app's texts", () => {
    render(<ConfirmSheet{...question} onCancel={() => {}} onConfirm={() => {}} texts={{ cancel: "Abbrechen" }} />);

    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });

  it("puts the data attributes it is given on the Cancel and the action button", () => {
    render(
      <ConfirmSheet
        {...question}
        cancelAttributes={{ "data-anchor": "dialog:cancel" }}
        actionAttributes={{ "data-anchor": "dialog:action" }}
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: "Cancel" })).toHaveAttribute("data-anchor", "dialog:cancel");
    expect(screen.getByRole("button", { name: "Delete Note" })).toHaveAttribute("data-anchor", "dialog:action");
  });

  describe("while busy", () => {
    it("disables both buttons", () => {
      render(<ConfirmSheet {...question} busy onCancel={() => {}} onConfirm={() => {}} />);

      expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Delete Note" })).toBeDisabled();
    });

    it("ignores Escape", async () => {
      const onCancel = vi.fn();
      render(<ConfirmSheet {...question} busy onCancel={onCancel} onConfirm={() => {}} />);

      await userEvent.keyboard("{Escape}");

      expect(onCancel).not.toHaveBeenCalled();
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    });

    it("keeps both buttons enabled when it is not busy", () => {
      render(<ConfirmSheet {...question} onCancel={() => {}} onConfirm={() => {}} />);

      expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Delete Note" })).toBeEnabled();
    });
  });

  describe("with an error", () => {
    it("shows it in an alert", () => {
      render(<ConfirmSheet {...question} error="Disk full" onCancel={() => {}} onConfirm={() => {}} />);

      expect(screen.getByRole("alert")).toHaveTextContent("Disk full");
    });

    it("shows no alert without one", () => {
      render(<ConfirmSheet {...question} onCancel={() => {}} onConfirm={() => {}} />);

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});

function deferred() {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("ConfirmHost", () => {
  it("shows nothing while no question is open", () => {
    render(<ConfirmHost />);

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("shows the question as an alertdialog named by its title and described by its text", () => {
    render(<ConfirmHost />);

    void ask();

    const dialog = screen.getByRole("alertdialog", { name: question.title });
    expect(dialog).toHaveAccessibleDescription(question.text);
    expect(screen.getByRole("button", { name: "Delete Note" })).toBeInTheDocument();
  });

  it("starts with focus on Cancel", () => {
    render(<ConfirmHost />);

    void ask();

    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("resolves true on the action button and closes", async () => {
    render(<ConfirmHost />);
    const answer = ask();

    await userEvent.click(screen.getByRole("button", { name: "Delete Note" }));

    await expect(answer).resolves.toBe(true);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("resolves false on Cancel and closes", async () => {
    render(<ConfirmHost />);
    const answer = ask();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await expect(answer).resolves.toBe(false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("resolves false on Escape and closes", async () => {
    render(<ConfirmHost />);
    const answer = ask();

    await userEvent.keyboard("{Escape}");

    await expect(answer).resolves.toBe(false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("resolves false when the scrim is pressed and closes, with dismissOnScrim", async () => {
    render(<ConfirmHost />);
    const answer = ask({ ...question, dismissOnScrim: true });

    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("alertdialog").parentElement! });

    await expect(answer).resolves.toBe(false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps the sheet open and the question pending when the question sets dismissOnScrim to false", async () => {
    render(<ConfirmHost />);
    let settled = false;
    void ask({ ...question, dismissOnScrim: false }).then(() => {
      settled = true;
    });

    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("alertdialog").parentElement! });

    expect(screen.getByRole("alertdialog", { name: question.title })).toBeInTheDocument();
    expect(settled).toBe(false);
  });

  it("answers the first question false when a second is asked, and shows the second", async () => {
    render(<ConfirmHost />);
    const first = ask();
    const second = ask({ title: "Delete the note “Plans”?", text: "Gone.", action: "Delete Plan" });

    await expect(first).resolves.toBe(false);
    expect(screen.getByRole("alertdialog", { name: "Delete the note “Plans”?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete Plan" }));
    await expect(second).resolves.toBe(true);
  });

  it("styles the action as dangerous by default", () => {
    render(<ConfirmHost />);

    void ask();

    expect(screen.getByRole("button", { name: "Delete Note" })).toHaveClass("btn--danger");
    expect(screen.getByRole("button", { name: "Delete Note" })).not.toHaveClass("btn--primary");
  });

  it("styles the action as primary when the question is safe", () => {
    render(<ConfirmHost />);

    void ask({ title: "Continue?", text: "Adds a draft.", action: "Continue", safe: true });

    const action = screen.getByRole("button", { name: "Continue" });
    expect(action).toHaveClass("btn--primary");
    expect(action).not.toHaveClass("btn--danger");
  });

  it("renames Cancel with the app's texts", () => {
    render(<ConfirmHost texts={{ cancel: "Abbrechen" }} />);

    void ask();

    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });

  it("uses the question's own cancel label instead of Cancel and the app's texts", () => {
    render(<ConfirmHost texts={{ cancel: "Abbrechen" }} />);

    void ask({ ...question, cancel: "Keep Editing" });

    expect(screen.getByRole("button", { name: "Keep Editing" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abbrechen" })).not.toBeInTheDocument();
  });

  it("resolves true on Return when the question's default button is the action", async () => {
    render(<ConfirmHost />);
    const answer = ask({ ...question, defaultButton: "action" });

    expect(screen.getByRole("button", { name: "Delete Note" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    await expect(answer).resolves.toBe(true);
  });

  it("lists the question's items", () => {
    render(<ConfirmHost />);

    void ask({ ...question, items: ["Ideas", "Plans"] });

    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["Ideas", "Plans"]);
  });

  it("answers an open question false and closes the sheet on resetConfirm", async () => {
    render(<ConfirmHost />);
    const answer = ask();

    act(() => resetConfirm());

    await expect(answer).resolves.toBe(false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("puts the question's data attributes on the Cancel and the action button", () => {
    render(<ConfirmHost />);

    void ask({ ...question, cancelAttributes: { "data-anchor": "dialog:cancel" }, actionAttributes: { "data-anchor": "dialog:action" } });

    expect(screen.getByRole("button", { name: "Cancel" })).toHaveAttribute("data-anchor", "dialog:cancel");
    expect(screen.getByRole("button", { name: "Delete Note" })).toHaveAttribute("data-anchor", "dialog:action");
  });

  describe("with a motion time", () => {
    const sheet = () => screen.getByRole("alertdialog", { name: question.title, hidden: true });

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      document.documentElement.style.setProperty("--motion-base", "150ms");
    });

    afterEach(() => {
      document.documentElement.style.removeProperty("--motion-base");
      vi.useRealTimers();
    });

    it("keeps an answered sheet marked leaving and inert until the time has passed, then removes it", async () => {
      render(<ConfirmHost />);
      void ask();

      await userEvent.click(screen.getByRole("button", { name: "Delete Note" }));

      expect(sheet().parentElement).toHaveAttribute("data-leaving");
      expect(sheet().parentElement).toHaveAttribute("inert");
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(sheet()).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(screen.queryByRole("alertdialog", { hidden: true })).not.toBeInTheDocument();
    });

    it("resolves the answer when it is given, not after the fade", async () => {
      render(<ConfirmHost />);
      const answer = ask();

      await userEvent.click(screen.getByRole("button", { name: "Delete Note" }));

      await expect(answer).resolves.toBe(true);
      expect(sheet()).toBeInTheDocument();
    });

    it("fades out a cancelled sheet too, with false as the answer", async () => {
      render(<ConfirmHost />);
      const answer = ask();

      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

      await expect(answer).resolves.toBe(false);
      expect(sheet().parentElement).toHaveAttribute("data-leaving");
    });

    it("shows a question asked during the fade as a fresh sheet, not leaving", async () => {
      render(<ConfirmHost />);
      void ask();
      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

      void ask({ title: "Delete the note “Plans”?", text: "Gone.", action: "Delete Plan" });

      const next = screen.getByRole("alertdialog", { name: "Delete the note “Plans”?" });
      expect(next.parentElement).not.toHaveAttribute("data-leaving");
      expect(next.parentElement).not.toHaveAttribute("inert");
    });

    it("removes the sheet at once when the stylesheet sets no motion time", async () => {
      document.documentElement.style.removeProperty("--motion-base");
      render(<ConfirmHost />);
      void ask();

      await userEvent.click(screen.getByRole("button", { name: "Delete Note" }));

      expect(screen.queryByRole("alertdialog", { hidden: true })).not.toBeInTheDocument();
    });
  });

  describe("with a run", () => {
    function askToRun(run: () => Promise<void>) {
      const settled = { done: false };
      const answer = ask({ ...question, run });
      void answer.then(() => {
        settled.done = true;
      });
      return { answer, settled };
    }
    const actionButton = () => screen.getByRole("button", { name: "Delete Note" });
    const cancelButton = () => screen.getByRole("button", { name: "Cancel" });

    it("resolves true at once without a run", async () => {
      render(<ConfirmHost />);
      const answer = ask();

      await userEvent.click(actionButton());

      await expect(answer).resolves.toBe(true);
    });

    it("runs the action when the action button is pressed", async () => {
      render(<ConfirmHost />);
      const run = vi.fn(() => deferred().promise);
      askToRun(run);

      await userEvent.click(actionButton());

      expect(run).toHaveBeenCalled();
    });

    describe("that hangs", () => {
      beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      const startHanging = async () => {
        render(<ConfirmHost />);
        const asked = askToRun(() => new Promise<void>(() => {}));
        await userEvent.click(actionButton());
        return asked;
      };

      it("keeps Cancel off for the first ten seconds", async () => {
        await startHanging();

        await act(() => vi.advanceTimersByTimeAsync(9_000));

        expect(cancelButton()).toBeDisabled();
      });

      it("lets Cancel leave it after ten seconds, answering false", async () => {
        const { answer } = await startHanging();
        await act(() => vi.advanceTimersByTimeAsync(10_000));

        await userEvent.click(cancelButton());

        await expect(answer).resolves.toBe(false);
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      });

      it("lets Escape leave it after ten seconds", async () => {
        const { answer } = await startHanging();
        await act(() => vi.advanceTimersByTimeAsync(10_000));

        await userEvent.keyboard("{Escape}");

        await expect(answer).resolves.toBe(false);
      });

      it("shows the next question at once once it was left", async () => {
        await startHanging();
        await act(() => vi.advanceTimersByTimeAsync(10_000));
        await userEvent.click(cancelButton());

        act(() => void confirm({ title: "Empty the trash?", text: "Twelve notes go.", action: "Empty Trash" }));
        await act(() => vi.advanceTimersByTimeAsync(500));

        expect(screen.getByRole("alertdialog", { name: "Empty the trash?" })).toBeInTheDocument();
      });
    });

    it("stays busy in a host that mounts again while the run is under way", async () => {
      const { unmount } = render(<ConfirmHost />);
      askToRun(() => deferred().promise);
      await userEvent.click(actionButton());

      unmount();
      render(<ConfirmHost />);

      expect(actionButton()).toBeDisabled();
      expect(cancelButton()).toBeDisabled();
    });

    describe("while it is pending", () => {
      it("disables both buttons", async () => {
        render(<ConfirmHost />);
        askToRun(() => deferred().promise);

        await userEvent.click(actionButton());

        expect(cancelButton()).toBeDisabled();
        expect(actionButton()).toBeDisabled();
      });

      it("keeps the sheet and the question open on Escape", async () => {
        render(<ConfirmHost />);
        const { settled } = askToRun(() => deferred().promise);
        await userEvent.click(actionButton());

        await userEvent.keyboard("{Escape}");

        expect(screen.getByRole("alertdialog", { name: question.title })).toBeInTheDocument();
        expect(settled.done).toBe(false);
      });

      it("keeps the sheet and the question open when the scrim is pressed", async () => {
        render(<ConfirmHost />);
        const { settled } = askToRun(() => deferred().promise);
        await userEvent.click(actionButton());

        await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("alertdialog").parentElement! });

        expect(screen.getByRole("alertdialog", { name: question.title })).toBeInTheDocument();
        expect(settled.done).toBe(false);
      });
    });

    it("closes the sheet and resolves true when the run succeeds", async () => {
      render(<ConfirmHost />);
      const pending = deferred();
      const { answer } = askToRun(() => pending.promise);
      await userEvent.click(actionButton());

      await act(async () => pending.resolve());

      await expect(answer).resolves.toBe(true);
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    describe("when another question is asked while it is pending", () => {
      const later: Question = { title: "Delete the note “Plans”?", text: "Gone.", action: "Delete Plan" };

      it("resolves the first question true once the run succeeds, and shows the second one afterwards", async () => {
        render(<ConfirmHost />);
        const pending = deferred();
        const { answer: first } = askToRun(() => pending.promise);
        await userEvent.click(actionButton());

        const second = ask(later);

        expect(screen.getByRole("alertdialog", { name: question.title })).toBeInTheDocument();
        expect(screen.queryByRole("alertdialog", { name: later.title })).not.toBeInTheDocument();
        await act(async () => pending.resolve());
        await expect(first).resolves.toBe(true);
        expect(screen.getByRole("alertdialog", { name: later.title })).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        await expect(second).resolves.toBe(false);
      });

      it("resolves the second question with its own answer", async () => {
        render(<ConfirmHost />);
        const pending = deferred();
        askToRun(() => pending.promise);
        await userEvent.click(actionButton());
        const second = ask(later);
        await act(async () => pending.resolve());

        await userEvent.click(screen.getByRole("button", { name: "Delete Plan" }));

        await expect(second).resolves.toBe(true);
      });
    });

    it("answers a waiting question false on resetConfirm", async () => {
      render(<ConfirmHost />);
      askToRun(() => deferred().promise);
      await userEvent.click(actionButton());
      const waiting = ask({ title: "Delete the note “Plans”?", text: "Gone.", action: "Delete Plan" });

      act(() => resetConfirm());

      await expect(waiting).resolves.toBe(false);
    });

    describe("when it fails", () => {
      it("keeps the sheet, shows the message in an alert and enables the buttons again", async () => {
        render(<ConfirmHost />);
        const pending = deferred();
        const { settled } = askToRun(() => pending.promise);
        await userEvent.click(actionButton());

        await act(async () => pending.reject(new Error("Disk full")));

        expect(screen.getByRole("alert")).toHaveTextContent("Disk full");
        expect(screen.getByRole("alertdialog", { name: question.title })).toBeInTheDocument();
        expect(cancelButton()).toBeEnabled();
        expect(actionButton()).toBeEnabled();
        expect(settled.done).toBe(false);
      });

      it("retries when the action is pressed again, and resolves true once it succeeds", async () => {
        render(<ConfirmHost />);
        const first = deferred();
        const second = deferred();
        const attempts = [first, second];
        const { answer } = askToRun(() => attempts.shift()!.promise);
        await userEvent.click(actionButton());
        await act(async () => first.reject(new Error("Disk full")));

        await userEvent.click(actionButton());
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(actionButton()).toBeDisabled();
        await act(async () => second.resolve());

        await expect(answer).resolves.toBe(true);
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      });

      it("resolves false on Cancel", async () => {
        render(<ConfirmHost />);
        const pending = deferred();
        const { answer } = askToRun(() => pending.promise);
        await userEvent.click(actionButton());
        await act(async () => pending.reject(new Error("Disk full")));

        await userEvent.click(cancelButton());

        await expect(answer).resolves.toBe(false);
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      });

      it("shows the failed text when the rejection is not an Error", async () => {
        render(<ConfirmHost />);
        const pending = deferred();
        askToRun(() => pending.promise);
        await userEvent.click(actionButton());

        await act(async () => pending.reject("nope"));

        expect(screen.getByRole("alert")).toHaveTextContent("That didn't work.");
      });

      it("shows the app's failed text when the rejection is not an Error", async () => {
        render(<ConfirmHost texts={{ failed: "Das hat nicht geklappt." }} />);
        const pending = deferred();
        askToRun(() => pending.promise);
        await userEvent.click(actionButton());

        await act(async () => pending.reject("nope"));

        expect(screen.getByRole("alert")).toHaveTextContent("Das hat nicht geklappt.");
      });

      it("starts a following question without the old error", async () => {
        render(<ConfirmHost />);
        const pending = deferred();
        const { answer } = askToRun(() => pending.promise);
        await userEvent.click(actionButton());
        await act(async () => pending.reject(new Error("Disk full")));

        void ask({ ...question, title: "Delete the note “Plans”?" });

        await expect(answer).resolves.toBe(false);
        expect(screen.getByRole("alertdialog", { name: "Delete the note “Plans”?" })).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(cancelButton()).toBeEnabled();
      });
    });
  });
});

describe("askedConfirmation", () => {
  it("is null while no question is open", () => {
    expect(askedConfirmation()).toBeNull();
  });

  it("returns the open question's fields", () => {
    void ask();

    expect(askedConfirmation()).toMatchObject({ title: question.title, text: question.text, action: question.action });
  });

  it("gives each successive question an id of its own", () => {
    void ask();
    const first = askedConfirmation()!.id;
    act(() => askedConfirmation()!.answer(false));

    void ask();
    const second = askedConfirmation()!.id;

    expect(typeof first).toBe("number");
    expect(second).not.toBe(first);
  });

  it("gives a question that replaces an open one a different id", () => {
    void ask();
    const first = askedConfirmation()!.id;

    void ask({ ...question, title: "Delete the note “Plans”?" });

    expect(askedConfirmation()!.id).not.toBe(first);
  });

  it("resolves the question with the answer given through it, then returns null", async () => {
    const answer = ask();

    act(() => askedConfirmation()!.answer(true));

    await expect(answer).resolves.toBe(true);
    expect(askedConfirmation()).toBeNull();
  });
});
