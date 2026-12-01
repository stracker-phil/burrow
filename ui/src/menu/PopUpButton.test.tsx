import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeMenu, MenuHost, PopUpButton, resetOverlays, type PopUpButtonProps, type PopUpOption } from "../index";

afterEach(() => {
  act(() => {
    closeMenu();
    resetOverlays();
  });
});

const OPTIONS = [
  { value: "open", label: "Open" },
  { value: "done", label: "Done" },
  { value: "later", label: "Later" },
] as const;

type Choice = (typeof OPTIONS)[number]["value"];

type Extra = Partial<Omit<PopUpButtonProps<Choice>, "value" | "options" | "onChange">>;

function renderButton(value: Choice = "open", extra: Extra = {}) {
  const onChange = vi.fn();
  render(
    <>
      <label htmlFor="status">Status</label>
      <PopUpButton id="status" value={value} options={OPTIONS} onChange={onChange} {...extra} />
      <MenuHost />
    </>,
  );
  return onChange;
}

const button = (name = "Status") => screen.getByRole("button", { name });
const choices = () => screen.getAllByRole("menuitemradio").map((r) => r.textContent);

describe("PopUpButton", () => {
  describe("the button", () => {
    it("shows the label of the current option and no menu", () => {
      renderButton("done");

      expect(screen.getByRole("button", { name: "Status" })).toHaveTextContent("Done");
      expect(button()).toHaveAttribute("aria-haspopup", "menu");
      expect(button()).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("shows nothing for a value that is not among the options", () => {
      render(<PopUpButton value={"gone" as Choice} options={OPTIONS} onChange={() => {}} />);

      expect(screen.getByRole("button")).toHaveAccessibleName("");
    });

    it("renders one hidden sizer per option so the button is as wide as its widest label", () => {
      renderButton("open");

      for (const option of OPTIONS) {
        const sizers = screen.getAllByText(option.label).filter((el) => el.getAttribute("aria-hidden") === "true");
        expect(sizers).toHaveLength(1);
      }
    });

    it("is named by the current label alone, not by its hidden sizers", () => {
      render(<PopUpButton value="open" options={OPTIONS} onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
    });

    it("is named by its aria-label", () => {
      renderButton("open", { "aria-label": "Task status" });

      expect(button("Task status")).toBeInTheDocument();
    });

    it("marks itself invalid only when told so", () => {
      renderButton("open", { "aria-invalid": true });

      expect(button()).toHaveAttribute("aria-invalid", "true");
    });

    it("is not marked invalid by default", () => {
      renderButton();

      expect(button()).not.toHaveAttribute("aria-invalid");
    });

    it("adds the given class name", () => {
      renderButton("open", { className: "wide" });

      expect(button()).toHaveClass("wide");
    });

    it("is disabled and does not open when disabled", async () => {
      renderButton("open", { disabled: true });

      await userEvent.click(button());

      expect(button()).toBeDisabled();
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  describe("opening", () => {
    it("lists the options as radio rows with the current one checked", async () => {
      renderButton("done");

      await userEvent.click(button());

      expect(choices()).toEqual(["Open", "Done", "Later"]);
      expect(screen.getByRole("menuitemradio", { name: "Done" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("menuitemradio", { name: "Open" })).toHaveAttribute("aria-checked", "false");
      expect(screen.getByRole("menuitemradio", { name: "Later" })).toHaveAttribute("aria-checked", "false");
    });

    it("starts on the current option", async () => {
      renderButton("later");

      await userEvent.click(button());

      expect(screen.getByRole("menuitemradio", { name: "Later" })).toHaveFocus();
    });

    it("names the menu by the label that names the button", async () => {
      renderButton();

      await userEvent.click(button());

      expect(screen.getByRole("menu", { name: "Status" })).toBeInTheDocument();
    });

    it("names both button and menu by its aria-label", async () => {
      renderButton("open", { "aria-label": "Task status" });

      await userEvent.click(button("Task status"));

      expect(screen.getByRole("menu", { name: "Task status" })).toBeInTheDocument();
    });

    it("reports itself expanded while its menu is open", async () => {
      renderButton();

      await userEvent.click(button());

      expect(screen.getByRole("button", { name: "Status", expanded: true })).toBeInTheDocument();
    });

    it.each(["{ArrowDown}", "{ArrowUp}"])("opens on %s while the button has the focus", async (key) => {
      renderButton();
      button().focus();

      await userEvent.keyboard(key);

      expect(screen.getByRole("menu", { name: "Status" })).toBeInTheDocument();
    });

    it("closes on a second click and is no longer expanded", async () => {
      renderButton();
      await userEvent.click(button());

      await userEvent.click(button());

      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(button()).toHaveAttribute("aria-expanded", "false");
    });

    it("closes on Escape and takes the focus back", async () => {
      renderButton();
      await userEvent.click(button());

      await userEvent.keyboard("{Escape}");

      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(button()).toHaveFocus();
      expect(button()).toHaveAttribute("aria-expanded", "false");
    });
  });

  describe("choosing", () => {
    it("hands another option's value to the app and closes the menu", async () => {
      const onChange = renderButton();
      await userEvent.click(button());

      await userEvent.click(screen.getByRole("menuitemradio", { name: "Later" }));

      expect(onChange).toHaveBeenCalledWith("later");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("hands nothing to the app when the current option is chosen, and closes the menu", async () => {
      const onChange = renderButton();
      await userEvent.click(button());

      await userEvent.click(screen.getByRole("menuitemradio", { name: "Open" }));

      expect(onChange).not.toHaveBeenCalled();
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("chooses the highlighted option with the keyboard", async () => {
      const onChange = renderButton();
      button().focus();
      await userEvent.keyboard("{ArrowDown}");

      await userEvent.keyboard("{ArrowDown}{Enter}");

      expect(onChange).toHaveBeenCalledWith("done");
      expect(button()).toHaveFocus();
    });

    it("hands numeric values to the app as numbers", async () => {
      const onChange = vi.fn();
      const sizes: readonly PopUpOption<number>[] = [
        { value: 10, label: "Ten" },
        { value: 25, label: "Twenty-five" },
      ];
      render(
        <>
          <PopUpButton aria-label="Page size" value={10} options={sizes} onChange={onChange} />
          <MenuHost />
        </>,
      );
      await userEvent.click(screen.getByRole("button", { name: "Page size" }));

      await userEvent.click(screen.getByRole("menuitemradio", { name: "Twenty-five" }));

      expect(onChange).toHaveBeenCalledWith(25);
    });
  });

  describe("search", () => {
    it("has no search field by default", async () => {
      renderButton();

      await userEvent.click(button());

      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("gives the menu a search field that narrows the options", async () => {
      const onChange = renderButton("open", { search: "Find a status" });
      await userEvent.click(button());

      await userEvent.type(screen.getByRole("textbox", { name: "Find a status" }), "lat");

      expect(choices()).toEqual(["Later"]);
      await userEvent.keyboard("{Enter}");
      expect(onChange).toHaveBeenCalledWith("later");
    });
  });

  describe("ref", () => {
    it("hands the button to an object ref", () => {
      const ref = createRef<HTMLButtonElement>();

      render(<PopUpButton ref={ref} aria-label="Status" value="open" options={OPTIONS} onChange={() => {}} />);

      expect(ref.current).toBe(button());
    });

    it("hands the button to a callback ref", () => {
      const received: (HTMLButtonElement | null)[] = [];

      render(
        <PopUpButton
          ref={(element) => {
            received.push(element);
          }}
          aria-label="Status"
          value="open"
          options={OPTIONS}
          onChange={() => {}}
        />,
      );

      expect(received).toContain(button());
    });
  });
});
