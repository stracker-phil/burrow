import { act, render, screen, within } from "@testing-library/react";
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

type Extra = Partial<Omit<PopUpButtonProps<Choice>, "value" | "onChange">>;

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

  describe("disabled options", () => {
    const WITH_LOCKED = [
      { value: "open", label: "Open" },
      { value: "done", label: "Done", disabled: true },
      { value: "later", label: "Later" },
    ] as const;

    it("greys a disabled option in the menu and leaves the others", async () => {
      renderButton("open", { options: WITH_LOCKED });
      await userEvent.click(button());

      expect(screen.getByRole("menuitemradio", { name: "Done" })).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByRole("menuitemradio", { name: "Later" })).not.toHaveAttribute("aria-disabled");
    });

    it("hands nothing to the app when a disabled option is clicked", async () => {
      const onChange = renderButton("open", { options: WITH_LOCKED });
      await userEvent.click(button());

      await userEvent.click(screen.getByRole("menuitemradio", { name: "Done" }));

      expect(onChange).not.toHaveBeenCalled();
    });

    it("still hands over an enabled option", async () => {
      const onChange = renderButton("open", { options: WITH_LOCKED });
      await userEvent.click(button());

      await userEvent.click(screen.getByRole("menuitemradio", { name: "Later" }));

      expect(onChange).toHaveBeenCalledWith("later");
    });
  });

  describe("option titles", () => {
    const WITH_TITLES = [
      { value: "open", label: "Open", title: "Still to do" },
      { value: "done", label: "Done" },
    ] as const;

    it("becomes the tooltip of the option's menu row", async () => {
      renderButton("open", { options: WITH_TITLES });

      await userEvent.click(button());

      expect(screen.getByRole("menuitemradio", { name: "Open" })).toHaveAttribute("title", "Still to do");
    });

    it("leaves a row without a title without a tooltip", async () => {
      renderButton("open", { options: WITH_TITLES });

      await userEvent.click(button());

      expect(screen.getByRole("menuitemradio", { name: "Done" })).not.toHaveAttribute("title");
    });
  });

  describe("attributes", () => {
    it("puts the data attributes it is given on the button", () => {
      renderButton("open", { attributes: { "data-field": "status" } });

      expect(button()).toHaveAttribute("data-field", "status");
    });

    it("puts an option's data attributes on its menu row only", async () => {
      renderButton("open", {
        options: [
          { value: "open", label: "Open", attributes: { "data-choice": "open" } },
          { value: "done", label: "Done" },
        ],
      });

      await userEvent.click(button());

      expect(screen.getByRole("menuitemradio", { name: "Open" })).toHaveAttribute("data-choice", "open");
      expect(screen.getByRole("menuitemradio", { name: "Done" })).not.toHaveAttribute("data-choice");
    });
  });

  describe("icon and caption", () => {
    it("renders the icon before the value", () => {
      renderButton("open", { icon: <svg data-testid="profile-icon" /> });

      const icon = screen.getByTestId("profile-icon");
      const value = within(button()).getAllByText("Open")[0];
      expect(icon.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("hides the icon from assistive tech", () => {
      renderButton("open", { icon: <svg data-testid="profile-icon" /> });

      expect(screen.getByTestId("profile-icon").closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "true");
    });

    it("renders the caption in the button before the value", () => {
      renderButton("open", { caption: "Profile" });

      const caption = within(button()).getByText("Profile");
      const value = within(button()).getAllByText("Open")[0];
      expect(caption.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(caption).toHaveClass("popup-button__caption");
    });

    it("renders neither without them", () => {
      renderButton();

      expect(button().querySelector(".popup-button__caption")).toBeNull();
      expect(button().querySelector(".popup-button__icon")).toBeNull();
    });

    it("is still named by its aria-label when it has a caption and an icon", () => {
      renderButton("open", { "aria-label": "Task status", caption: "Profile", icon: <svg /> });

      expect(button("Task status")).toBeInTheDocument();
    });
  });

  describe("groups", () => {
    const SCHEMES = [
      { caption: "Light", options: [{ value: "paper", label: "Paper" }, { value: "sand", label: "Sand" }] },
      { caption: "Dark", options: [{ value: "slate", label: "Slate" }] },
      { value: "system", label: "Match system" },
    ] as const;

    function renderGroups(value = "sand", options: PopUpButtonProps<string>["options"] = SCHEMES) {
      const onChange = vi.fn();
      render(
        <>
          <PopUpButton aria-label="Scheme" value={value} options={options} onChange={onChange} />
          <MenuHost />
        </>,
      );
      return onChange;
    }

    it("shows a caption with its rows", async () => {
      renderGroups();

      await userEvent.click(screen.getByRole("button", { name: "Scheme" }));

      const light = screen.getByRole("group", { name: "Light" });
      expect(within(light).getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Paper", "Sand"]);
      expect(within(screen.getByRole("group", { name: "Dark" })).getByRole("menuitemradio", { name: "Slate" })).toBeInTheDocument();
    });

    it("shows the current option of a group as the button's text and checks it", async () => {
      renderGroups("slate");
      expect(screen.getByRole("button", { name: "Scheme" })).toHaveTextContent("Slate");

      await userEvent.click(screen.getByRole("button", { name: "Scheme" }));

      expect(screen.getByRole("menuitemradio", { name: "Slate" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("menuitemradio", { name: "Sand" })).toHaveAttribute("aria-checked", "false");
    });

    it("hands the value of a grouped option to the app", async () => {
      const onChange = renderGroups();
      await userEvent.click(screen.getByRole("button", { name: "Scheme" }));

      await userEvent.click(screen.getByRole("menuitemradio", { name: "Slate" }));

      expect(onChange).toHaveBeenCalledWith("slate");
    });

    it("sets a plain option after a group off by a separator", async () => {
      renderGroups();

      await userEvent.click(screen.getByRole("button", { name: "Scheme" }));

      const separator = screen.getByRole("separator");
      const slate = screen.getByRole("menuitemradio", { name: "Slate" });
      const system = screen.getByRole("menuitemradio", { name: "Match system" });
      expect(slate.compareDocumentPosition(separator) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(separator.compareDocumentPosition(system) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getByRole("group", { name: "Dark" })).not.toContainElement(system);
    });

    it("puts no separator between plain options", async () => {
      renderGroups("open", OPTIONS);

      await userEvent.click(screen.getByRole("button", { name: "Scheme" }));

      expect(screen.queryByRole("separator")).not.toBeInTheDocument();
    });

    it("puts no separator before a plain option that opens the list", async () => {
      renderGroups("system", [{ value: "system", label: "Match system" }, SCHEMES[0]]);

      await userEvent.click(screen.getByRole("button", { name: "Scheme" }));

      expect(screen.queryByRole("separator")).not.toBeInTheDocument();
    });
  });

  describe("placeholder", () => {
    it("shows while the value is none of the options", () => {
      render(<PopUpButton value={"gone" as Choice} options={OPTIONS} placeholder="Choose a status" onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "Choose a status" })).toBeInTheDocument();
      expect(screen.getByRole("button").querySelector("[data-placeholder]")).toHaveTextContent("Choose a status");
    });

    it("gives way to the label of a matching option", () => {
      render(<PopUpButton value="done" options={OPTIONS} placeholder="Choose a status" onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
      expect(screen.getByRole("button").querySelector("[data-placeholder]")).toBeNull();
    });

    it("checks no option in the opened menu", async () => {
      render(
        <>
          <PopUpButton aria-label="Status" value={"gone" as Choice} options={OPTIONS} placeholder="Choose a status" onChange={() => {}} />
          <MenuHost />
        </>,
      );

      await userEvent.click(screen.getByRole("button", { name: "Status" }));

      expect(screen.queryByRole("menuitemradio", { checked: true })).not.toBeInTheDocument();
    });
  });

  describe("mono", () => {
    it("shows the button and its menu in the monospace font", async () => {
      renderButton("open", { mono: true });

      expect(button()).toHaveClass("popup-button--mono");
      await userEvent.click(button());

      expect(screen.getByRole("menu")).toHaveClass("menu--mono");
    });

    it("keeps the default font without it", async () => {
      renderButton();

      expect(button()).not.toHaveClass("popup-button--mono");
      await userEvent.click(button());

      expect(screen.getByRole("menu")).not.toHaveClass("menu--mono");
    });
  });

  describe("plain", () => {
    it("shows the chevron by default", () => {
      renderButton();

      expect(button().querySelector(".popup-button__chevron")).not.toBeNull();
    });

    it("leaves the chevron out", () => {
      renderButton("open", { plain: true });

      expect(button().querySelector(".popup-button__chevron")).toBeNull();
    });

    it("still opens its menu", async () => {
      renderButton("open", { plain: true });

      await userEvent.click(button());

      expect(screen.getByRole("menu", { name: "Status" })).toBeInTheDocument();
      expect(choices()).toEqual(["Open", "Done", "Later"]);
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
