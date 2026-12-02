import { useState } from "react";
import { render, screen } from "@testing-library/react";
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

const button = () => screen.getByRole("button", { name: "List name" });
const field = () => screen.getByRole<HTMLInputElement | HTMLTextAreaElement>("textbox", { name: "List name" });

describe("InlineText", () => {
  describe("showing", () => {
    it("shows the value as a button named by the label", () => {
      render(<Harness />);
      expect(button()).toHaveTextContent("Groceries");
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
