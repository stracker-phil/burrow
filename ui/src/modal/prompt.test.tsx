import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askedPrompt, prompt, PromptHost, PromptSheet, resetOverlays, resetPrompt, type PromptQuestion } from "../index";

afterEach(() => {
  act(() => resetPrompt());
  resetOverlays();
});

const RENAME: PromptQuestion = { title: "Rename list", value: "Herb bed", action: "Rename" };

function ask(question: PromptQuestion = RENAME) {
  let answer!: Promise<string | null>;
  act(() => {
    answer = prompt(question);
  });
  const settled = { done: false };
  void answer.then(() => {
    settled.done = true;
  });
  return { answer, settled };
}

const field = () => screen.getByRole("textbox");
const action = (name = "Rename") => screen.getByRole("button", { name });

describe("prompt", () => {
  describe("the sheet", () => {
    it("shows nothing until a question is asked", () => {
      render(<PromptHost />);

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("opens with the title, the action and the text the field starts with", () => {
      render(<PromptHost />);

      ask();

      expect(screen.getByRole("dialog", { name: "Rename list" })).toBeInTheDocument();
      expect(field()).toHaveValue("Herb bed");
      expect(field()).toHaveFocus();
      expect(action()).toBeEnabled();
    });

    it("puts the data attributes it is given on the sheet, with its field and buttons inside", () => {
      render(<PromptHost />);

      ask({ ...RENAME, attributes: { "data-sheet": "rename-list" } });

      const sheet = screen.getByRole("dialog", { name: "Rename list" });
      expect(sheet).toHaveAttribute("data-sheet", "rename-list");
      expect(within(sheet).getByRole("textbox")).toBeInTheDocument();
      expect(within(sheet).getByRole("button", { name: "Rename" })).toBeInTheDocument();
      expect(within(sheet).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    });

    it("names the field by the title, or by the label when there is one", () => {
      render(<PromptHost />);
      ask({ title: "New list", action: "Create" });
      expect(screen.getByRole("textbox", { name: "New list" })).toBeInTheDocument();
      expect(field()).toHaveValue("");
      expect(field()).not.toHaveAttribute("placeholder");

      ask({ title: "New list", label: "List name", action: "Create" });

      expect(screen.getByRole("textbox", { name: "List name" })).toHaveAttribute("placeholder", "List name");
    });

    it("shows the cancel text it is given", () => {
      render(<PromptHost texts={{ cancel: "Abbrechen" }} />);

      ask();

      expect(screen.getByRole("button", { name: "Abbrechen" })).toBeInTheDocument();
    });
  });

  describe("data attributes on the buttons", () => {
    it("lands the cancel attributes on Cancel and the action attributes on the action", () => {
      render(<PromptHost />);

      ask({ ...RENAME, cancelAttributes: { "data-anchor": "dialog:cancel" }, actionAttributes: { "data-anchor": "dialog:action" } });

      expect(screen.getByRole("button", { name: "Cancel" })).toHaveAttribute("data-anchor", "dialog:cancel");
      expect(action()).toHaveAttribute("data-anchor", "dialog:action");
    });
  });

  describe("answering", () => {
    it("resolves to the trimmed text on the action and closes", async () => {
      render(<PromptHost />);
      const { answer } = ask();

      await userEvent.clear(field());
      await userEvent.type(field(), "  Root vegetables  ");
      await userEvent.click(action());

      await expect(answer).resolves.toBe("Root vegetables");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("resolves to the text on Return", async () => {
      render(<PromptHost />);
      const { answer } = ask();

      await userEvent.type(field(), " beds{Enter}");

      await expect(answer).resolves.toBe("Herb bed beds");
    });

    it("resolves to null on Cancel and closes", async () => {
      render(<PromptHost />);
      const { answer } = ask();

      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

      await expect(answer).resolves.toBeNull();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("resolves to null on Escape and closes", async () => {
      render(<PromptHost />);
      const { answer } = ask();

      await userEvent.keyboard("{Escape}");

      await expect(answer).resolves.toBeNull();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  describe("the scrim", () => {
    const scrim = () => screen.getByRole("dialog").parentElement!;

    it("resolves to null when it is pressed and closes, with dismissOnScrim", async () => {
      render(<PromptHost />);
      const { answer } = ask({ ...RENAME, dismissOnScrim: true });

      await userEvent.pointer({ keys: "[MouseLeft>]", target: scrim() });

      await expect(answer).resolves.toBeNull();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("keeps the sheet open and the question pending when the question sets dismissOnScrim to false", async () => {
      render(<PromptHost />);
      const { settled } = ask({ ...RENAME, dismissOnScrim: false });

      await userEvent.pointer({ keys: "[MouseLeft>]", target: scrim() });

      expect(screen.getByRole("dialog", { name: "Rename list" })).toBeInTheDocument();
      expect(settled.done).toBe(false);
    });
  });

  describe("a blank field", () => {
    it.each(["", "   "])("disables the action for %j", async (text) => {
      render(<PromptHost />);
      ask();

      await userEvent.clear(field());
      if (text) await userEvent.type(field(), text);

      expect(action()).toBeDisabled();
    });

    it("sends nothing on Return and keeps the sheet open", async () => {
      render(<PromptHost />);
      const { settled } = ask();

      await userEvent.clear(field());
      await userEvent.keyboard("{Enter}");

      expect(settled.done).toBe(false);
      expect(screen.getByRole("dialog", { name: "Rename list" })).toBeInTheDocument();
    });

    it("enables the action again once there is text", async () => {
      render(<PromptHost />);
      ask();
      await userEvent.clear(field());

      await userEvent.type(field(), "x");

      expect(action()).toBeEnabled();
    });
  });

  describe("a second question", () => {
    it("answers the first with null and shows the second", async () => {
      render(<PromptHost />);
      const first = ask();

      ask({ title: "New list", action: "Create" });

      await expect(first.answer).resolves.toBeNull();
      expect(screen.getByRole("dialog", { name: "New list" })).toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "Rename list" })).not.toBeInTheDocument();
    });

    it("starts the field with the second question's text, not what was typed for the first", async () => {
      render(<PromptHost />);
      const first = ask();
      await userEvent.type(field(), " typed");
      expect(field()).toHaveValue("Herb bed typed");

      ask({ title: "Rename list", value: "Second", action: "Rename" });

      await expect(first.answer).resolves.toBeNull();
      expect(field()).toHaveValue("Second");
      expect(field()).toHaveFocus();
    });

    it("resolves to the text typed for the second", async () => {
      render(<PromptHost />);
      ask();
      const second = ask({ title: "New list", action: "Create" });

      await userEvent.clear(field());
      await userEvent.type(field(), "Salads");
      await userEvent.click(action("Create"));

      await expect(second.answer).resolves.toBe("Salads");
    });
  });

  describe("with a motion time", () => {
    const sheet = () => screen.getByRole("dialog", { name: "Rename list", hidden: true });

    beforeEach(() => {
      vi.useFakeTimers();
      document.documentElement.style.setProperty("--motion-base", "150ms");
    });

    afterEach(() => {
      document.documentElement.style.removeProperty("--motion-base");
      vi.useRealTimers();
    });

    it("keeps an answered sheet marked leaving and inert until the time has passed, then removes it", async () => {
      render(<PromptHost />);
      ask();

      fireEvent.click(action());

      expect(sheet().parentElement).toHaveAttribute("data-leaving");
      expect(sheet().parentElement).toHaveAttribute("inert");
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(sheet()).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(screen.queryByRole("dialog", { hidden: true })).not.toBeInTheDocument();
    });

    it("resolves the text when it is sent, not after the fade", async () => {
      render(<PromptHost />);
      const { answer } = ask();

      fireEvent.click(action());

      await expect(answer).resolves.toBe("Herb bed");
      expect(sheet()).toBeInTheDocument();
    });

    it("fades out a cancelled sheet too, with null as the answer", async () => {
      render(<PromptHost />);
      const { answer } = ask();

      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

      await expect(answer).resolves.toBeNull();
      expect(sheet().parentElement).toHaveAttribute("data-leaving");
    });

    it("removes the sheet at once when the stylesheet sets no motion time", async () => {
      document.documentElement.style.removeProperty("--motion-base");
      render(<PromptHost />);
      ask();

      fireEvent.click(action());

      expect(screen.queryByRole("dialog", { hidden: true })).not.toBeInTheDocument();
    });
  });

  describe("resetPrompt", () => {
    it("answers a pending question with null and closes the sheet", async () => {
      render(<PromptHost />);
      const { answer } = ask();

      act(() => resetPrompt());

      await expect(answer).resolves.toBeNull();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("is harmless with nothing pending", () => {
      render(<PromptHost />);

      expect(() => act(() => resetPrompt())).not.toThrow();
    });
  });
});

describe("askedPrompt", () => {
  it("is null while no question is open", () => {
    expect(askedPrompt()).toBeNull();
  });

  it("returns the open question's fields", () => {
    ask();

    expect(askedPrompt()).toMatchObject({ title: "Rename list", value: "Herb bed", action: "Rename" });
  });

  it("resolves the question with the text given through it, then returns null", async () => {
    const { answer } = ask();

    act(() => askedPrompt()!.answer("Kitchen herbs"));

    await expect(answer).resolves.toBe("Kitchen herbs");
    expect(askedPrompt()).toBeNull();
  });
});

describe("PromptSheet", () => {
  function renderSheet() {
    const answers: string[] = [];
    let cancelled = 0;
    render(
      <PromptSheet
        title="Rename bed"
        label="Bed name"
        value="Herbs"
        action="Rename"
        texts={{ cancel: "Keep" }}
        onCancel={() => void cancelled++}
        onSubmit={(text) => void answers.push(text)}
      />,
    );
    return { answers, cancelled: () => cancelled };
  }

  it("offers the value in a field named by its label", () => {
    renderSheet();

    expect(screen.getByRole("textbox", { name: "Bed name" })).toHaveValue("Herbs");
    expect(screen.getByRole("dialog", { name: "Rename bed" })).toBeInTheDocument();
  });

  it("sends the trimmed text", async () => {
    const { answers } = renderSheet();

    await userEvent.clear(screen.getByRole("textbox"));
    await userEvent.type(screen.getByRole("textbox"), "  Salad bed {Enter}");

    expect(answers).toEqual(["Salad bed"]);
  });

  it("cannot send an empty text", async () => {
    const { answers } = renderSheet();

    await userEvent.clear(screen.getByRole("textbox"));
    await userEvent.keyboard("{Enter}");

    expect(screen.getByRole("button", { name: "Rename" })).toBeDisabled();
    expect(answers).toEqual([]);
  });

  it("cancels by its translated Cancel button", async () => {
    const { cancelled } = renderSheet();

    await userEvent.click(screen.getByRole("button", { name: "Keep" }));

    expect(cancelled()).toBe(1);
  });
});
