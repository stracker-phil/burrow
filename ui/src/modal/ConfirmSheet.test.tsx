import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmHost, ConfirmSheet, confirm, resetConfirm, resetOverlays, type Question } from "../index";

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
  function renderSheet() {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmSheet {...question} onCancel={onCancel} onConfirm={onConfirm} />);
    return { onCancel, onConfirm };
  }

  it("shows the title and text as an alert dialog", () => {
    renderSheet();

    const dialog = screen.getByRole("alertdialog", { name: question.title });
    expect(dialog).toHaveAccessibleDescription(question.text);
    expect(screen.getByRole("button", { name: "Delete Note" })).toBeInTheDocument();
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

  it("cancels when the scrim is pressed", async () => {
    const { onCancel, onConfirm } = renderSheet();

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

  it("renames Cancel with the app's texts", () => {
    render(<ConfirmSheet{...question} onCancel={() => {}} onConfirm={() => {}} texts={{ cancel: "Abbrechen" }} />);

    expect(screen.getByRole("button", { name: "Abbrechen" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  });
});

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

  it("resolves false when the scrim is pressed and closes", async () => {
    render(<ConfirmHost />);
    const answer = ask();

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

  it("answers an open question false and closes the sheet on resetConfirm", async () => {
    render(<ConfirmHost />);
    const answer = ask();

    act(() => resetConfirm());

    await expect(answer).resolves.toBe(false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
