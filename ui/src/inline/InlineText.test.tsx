import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InlineText, type InlineTextProps } from "./../index";

beforeEach(() => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function Harness({ initial = "Groceries", onSave, ...props }: { initial?: string; onSave?: (text: string) => void } & Partial<InlineTextProps>) {
  const [value, setValue] = useState(initial);
  return (
    <InlineText
      label="List name"
      placeholder="Untitled"
      {...props}
      value={value}
      onSave={(text) => {
        setValue(text);
        onSave?.(text);
      }}
    />
  );
}

const button = () => screen.getByRole("button", { name: /^List name/ });
const field = () => screen.getByRole<HTMLInputElement | HTMLTextAreaElement>("textbox", { name: "List name" });

describe("InlineText", () => {
  describe("showing", () => {
    it("shows the value as a button named by the label and the value", () => {
      render(<Harness />);
      expect(button()).toHaveTextContent("Groceries");
      expect(button()).toHaveAccessibleName("List name: Groceries");
    });

    it("names the button by the label alone while the value is empty", () => {
      render(<Harness initial="" />);
      expect(button()).toHaveAccessibleName("List name");
    });

    it("shows the placeholder when the value is empty", () => {
      render(<Harness initial="" />);
      expect(button()).toHaveTextContent("Untitled");
      expect(button()).toHaveClass("inline-text--empty");
    });

    it("shows plain text without a button when read-only", () => {
      render(<Harness readOnly />);
      expect(screen.getByText("Groceries")).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("shows a dash for an empty read-only value", () => {
      render(<Harness readOnly initial="" />);
      expect(screen.getByText("—")).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });

  describe("editing", () => {
    it("turns into a focused input with the value selected on click", async () => {
      render(<Harness />);
      await userEvent.click(button());
      expect(field().tagName).toBe("INPUT");
      expect(field()).toHaveValue("Groceries");
      expect(field()).toHaveFocus();
      expect(field().selectionStart).toBe(0);
      expect(field().selectionEnd).toBe("Groceries".length);
    });

    it("turns into a textarea when multiline", async () => {
      render(<Harness multiline />);
      await userEvent.click(button());
      expect(field().tagName).toBe("TEXTAREA");
      expect(field()).toHaveFocus();
    });

    it("saves the trimmed text on Return and returns the focus to the button", async () => {
      const onSave = vi.fn();
      render(<Harness onSave={onSave} />);
      await userEvent.click(button());
      await userEvent.keyboard("  Hardware store  {Enter}");
      expect(onSave).toHaveBeenCalledWith("Hardware store");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(button()).toHaveTextContent("Hardware store");
      expect(button()).toHaveFocus();
    });

    it("saves when the field loses the focus", async () => {
      const onSave = vi.fn();
      render(
        <>
          <Harness onSave={onSave} />
          <button type="button">Elsewhere</button>
        </>,
      );
      await userEvent.click(button());
      await userEvent.keyboard("Pharmacy");
      await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));
      expect(onSave).toHaveBeenCalledWith("Pharmacy");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("keeps the field open when it loses the focus because the document did", async () => {
      const onSave = vi.fn();
      render(
        <>
          <Harness onSave={onSave} />
          <button type="button">Elsewhere</button>
        </>,
      );
      await userEvent.click(button());
      await userEvent.keyboard("Pharmacy");
      vi.spyOn(document, "hasFocus").mockReturnValue(false);
      await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));
      expect(field()).toHaveValue("Pharmacy");
      expect(onSave).not.toHaveBeenCalled();
    });

    it("keeps the old value on Escape without saving", async () => {
      const onSave = vi.fn();
      render(<Harness onSave={onSave} />);
      await userEvent.click(button());
      await userEvent.keyboard("Something else{Escape}");
      expect(onSave).not.toHaveBeenCalled();
      expect(button()).toHaveTextContent("Groceries");
      expect(button()).toHaveFocus();
    });

    it("does not pass Escape on to a keydown listener on the window", async () => {
      const onWindowKeyDown = vi.fn();
      window.addEventListener("keydown", onWindowKeyDown);
      try {
        render(<Harness />);
        await userEvent.click(button());
        await userEvent.keyboard("{Escape}");
        expect(onWindowKeyDown).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener("keydown", onWindowKeyDown);
      }
    });

    it("saves nothing when the text did not change", async () => {
      const onSave = vi.fn();
      render(<Harness onSave={onSave} />);
      await userEvent.click(button());
      await userEvent.keyboard("{Enter}");
      expect(onSave).not.toHaveBeenCalled();
      expect(button()).toHaveTextContent("Groceries");
    });

    it("does not let a click in the field reach a clickable parent", async () => {
      const onParentClick = vi.fn();
      render(
        <div onClick={onParentClick}>
          <Harness />
        </div>,
      );
      await userEvent.click(button());
      onParentClick.mockClear();
      await userEvent.click(field());
      expect(onParentClick).not.toHaveBeenCalled();
    });
  });

  describe("a refused text", () => {
    function RefusingHarness({ verdict }: { verdict: (text: string) => string | void | Promise<string | void> }) {
      const [value, setValue] = useState("Groceries");
      return (
        <InlineText
          label="List name"
          value={value}
          onSave={(text) => {
            const reason = verdict(text);
            if (reason instanceof Promise) return reason.then((r) => (r ? r : void setValue(text)));
            if (!reason) setValue(text);
            return reason;
          }}
        />
      );
    }

    const refuseSync = (text: string) => (text === "Chores" ? "Another list has that name." : undefined);
    const refuseAsync = async (text: string) => (text === "Chores" ? "Another list has that name." : undefined);

    it.each([
      ["a string", refuseSync],
      ["a promise of a string", refuseAsync],
    ])("keeps the field open with the reason when onSave returns %s", async (_case, verdict) => {
      render(<RefusingHarness verdict={verdict} />);
      await userEvent.click(button());

      await userEvent.keyboard("Chores{Enter}");

      expect(await screen.findByRole("alert")).toHaveTextContent("Another list has that name.");
      expect(field()).toHaveValue("Chores");
      expect(field()).toBeInvalid();
      expect(field()).toHaveFocus();
    });

    it("closes when the promise resolves to nothing", async () => {
      render(<RefusingHarness verdict={refuseAsync} />);
      await userEvent.click(button());

      await userEvent.keyboard("Errands{Enter}");

      expect(await screen.findByRole("button", { name: "List name: Errands" })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("clears the reason when the person types", async () => {
      render(<RefusingHarness verdict={refuseSync} />);
      await userEvent.click(button());
      await userEvent.keyboard("Chores{Enter}");
      expect(screen.getByRole("alert")).toBeInTheDocument();

      await userEvent.keyboard("2");

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(field()).toBeValid();
    });

    it("closes on Escape and shows no reason when the field opens again", async () => {
      render(<RefusingHarness verdict={refuseSync} />);
      await userEvent.click(button());
      await userEvent.keyboard("Chores{Enter}");

      await userEvent.keyboard("{Escape}");

      expect(button()).toHaveTextContent("Groceries");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await userEvent.click(button());
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(field()).toBeValid();
    });
  });

  describe("a save under way", () => {
    function SlowHarness({ answers, attempts }: { answers: ((reason?: string) => void)[]; attempts: string[] }) {
      return (
        <InlineText
          label="List name"
          value="Groceries"
          onSave={(text) => {
            attempts.push(text);
            return new Promise<string | void>((resolve) => answers.push(resolve));
          }}
        />
      );
    }

    it("is not sent again when the field is left again with the same text", async () => {
      const answers: ((reason?: string) => void)[] = [];
      const attempts: string[] = [];
      render(<SlowHarness answers={answers} attempts={attempts} />);
      await userEvent.click(button());
      await userEvent.keyboard("Errands{Enter}");

      await userEvent.click(field());
      await userEvent.keyboard("{Enter}");

      expect(attempts).toEqual(["Errands"]);
    });

    it("counts only the answer to the latest save", async () => {
      const answers: ((reason?: string) => void)[] = [];
      const attempts: string[] = [];
      render(<SlowHarness answers={answers} attempts={attempts} />);
      await userEvent.click(button());
      await userEvent.keyboard("Errands{Enter}");
      await userEvent.click(field());
      await userEvent.clear(field());
      await userEvent.keyboard("Chores{Enter}");

      answers[1]("That name is taken");
      answers[0]();

      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("That name is taken"));
      expect(field()).toHaveValue("Chores");
      expect(attempts).toEqual(["Errands", "Chores"]);
    });
  });

  describe("a save that rejects", () => {
    it("keeps the field open with the typed draft, and saves again on the next Return", async () => {
      const attempts: string[] = [];
      render(
        <InlineText
          label="List name"
          value="Groceries"
          onSave={(text) => {
            attempts.push(text);
            return Promise.reject(new Error("Disk full"));
          }}
        />,
      );
      await userEvent.click(button());

      await userEvent.keyboard("Errands{Enter}");

      await waitFor(() => expect(field()).toHaveFocus());
      expect(field()).toHaveValue("Errands");
      expect(attempts).toEqual(["Errands"]);
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(attempts).toEqual(["Errands", "Errands"]));
      expect(field()).toHaveValue("Errands");
    });
  });

  describe("required", () => {
    it("restores the old value and saves nothing when the field is emptied", async () => {
      const onSave = vi.fn();
      render(<Harness required onSave={onSave} />);
      await userEvent.click(button());
      await userEvent.keyboard("{Backspace}{Enter}");
      expect(onSave).not.toHaveBeenCalled();
      expect(button()).toHaveTextContent("Groceries");
    });

    it("saves an empty text when not required", async () => {
      const onSave = vi.fn();
      render(<Harness onSave={onSave} />);
      await userEvent.click(button());
      await userEvent.keyboard("{Backspace}{Enter}");
      expect(onSave).toHaveBeenCalledWith("");
      expect(button()).toHaveTextContent("Untitled");
    });
  });

  describe("multiline", () => {
    it("adds a line on Return without saving", async () => {
      const onSave = vi.fn();
      render(<Harness multiline onSave={onSave} />);
      await userEvent.click(button());
      await userEvent.keyboard("Milk{Enter}Eggs");
      expect(field()).toHaveValue("Milk\nEggs");
      expect(onSave).not.toHaveBeenCalled();
    });

    it("saves on ⌘Return and trims only the end", async () => {
      const onSave = vi.fn();
      render(<Harness multiline onSave={onSave} />);
      await userEvent.click(button());
      await userEvent.keyboard("  Milk  {Enter}{Enter}{Meta>}{Enter}{/Meta}");
      expect(onSave).toHaveBeenCalledWith("  Milk");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });
  });

  describe("controlled editing", () => {
    it("opens the field with the current value when editing is true", () => {
      render(<Harness editing onEditingChange={() => {}} />);
      expect(field()).toHaveValue("Groceries");
      expect(field()).toHaveFocus();
    });

    it("reports that editing ended when the field is finished", async () => {
      const onEditingChange = vi.fn();
      render(<Harness editing onEditingChange={onEditingChange} />);
      await userEvent.keyboard("{Enter}");
      expect(onEditingChange).toHaveBeenCalledWith(false);
    });

    it("reports that editing started on click", async () => {
      const onEditingChange = vi.fn();
      render(<Harness editing={false} onEditingChange={onEditingChange} />);
      await userEvent.click(button());
      expect(onEditingChange).toHaveBeenCalledWith(true);
    });
  });
});
