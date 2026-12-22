import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { SegmentedControl } from "../index";

const KINDS = ["classic", "scoped"] as const;
type Kind = (typeof KINDS)[number];

/** A control that lists every option it was asked to switch to. */
function Harness({ initial = "classic", pinned = false }: { initial?: Kind; pinned?: boolean }) {
  const [value, setValue] = useState<Kind>(initial);
  const [asked, setAsked] = useState<Kind[]>([]);
  return (
    <>
      <SegmentedControl
        label="Token kind"
        options={KINDS}
        value={value}
        onChange={(next) => {
          setAsked((list) => [...list, next]);
          if (!pinned) setValue(next);
        }}
      />
      <p>Asked for: {asked.join(", ") || "nothing"}</p>
    </>
  );
}

const ROOMS = ["attic", "cellar", "garden", "porch"] as const;

/** A control over four options that follows the app's choice and lists every option it was asked for. */
function RoomsHarness({ initial = "attic", disabledOptions, keepFocus = false }: { initial?: (typeof ROOMS)[number] | null; disabledOptions?: readonly (typeof ROOMS)[number][]; keepFocus?: boolean }) {
  const [value, setValue] = useState<(typeof ROOMS)[number] | null>(initial);
  const [asked, setAsked] = useState<string[]>([]);
  return (
    <>
      <SegmentedControl
        label="Room"
        options={ROOMS}
        value={value}
        disabledOptions={disabledOptions}
        keepFocus={keepFocus}
        onChange={(next) => {
          setAsked((list) => [...list, next]);
          setValue(next);
        }}
      />
      <p>Asked for: {asked.join(", ") || "nothing"}</p>
    </>
  );
}

const checked = () => screen.getAllByRole("radio").map((b) => b.getAttribute("aria-checked"));

describe("SegmentedControl", () => {
  describe("rendering", () => {
    it("is a radio group named by its label with a radio per option", () => {
      render(<SegmentedControl label="Token kind" options={KINDS} value="classic" onChange={() => {}} />);

      const group = screen.getByRole("radiogroup", { name: "Token kind" });
      expect(group).toBeInTheDocument();
      expect(screen.getAllByRole("radio").map((b) => b.textContent)).toEqual(["Classic", "Scoped"]);
    });

    it("checks the radio of the current value", () => {
      render(<SegmentedControl label="Token kind" options={KINDS} value="scoped" onChange={() => {}} />);

      expect(screen.getByRole("radio", { name: "Scoped" })).toBeChecked();
      expect(screen.getByRole("radio", { name: "Classic" })).not.toBeChecked();
    });

    it("checks none for a null value", () => {
      render(<SegmentedControl label="Token kind" options={KINDS} value={null} onChange={() => {}} />);

      expect(checked()).toEqual(["false", "false"]);
    });

    it("reads the given labels instead of the capitalized options", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" labels={{ a: "Alpha" }} onChange={() => {}} />);

      expect(screen.getAllByRole("radio").map((b) => b.textContent)).toEqual(["Alpha", "B"]);
    });

    it("renders a label that is a React node inside its radio", () => {
      render(
        <SegmentedControl
          label="Mode"
          options={["a", "b"] as const}
          value="a"
          labels={{
            a: (
              <>
                Alpha <kbd>⌘1</kbd>
              </>
            ),
          }}
          onChange={() => {}}
        />,
      );

      const radio = screen.getByRole("radio", { name: /Alpha/ });
      expect(within(radio).getByText("⌘1").tagName).toBe("KBD");
      expect(screen.getByRole("radio", { name: "B" })).toBeInTheDocument();
    });

    it("puts the data attributes it is given on the group", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" attributes={{ "data-switch": "mode" }} onChange={() => {}} />);

      expect(screen.getByRole("radiogroup", { name: "Mode" })).toHaveAttribute("data-switch", "mode");
    });

    it("puts an option's data attributes on its radio only", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" optionAttributes={{ b: { "data-option": "beta" } }} onChange={() => {}} />);

      expect(screen.getByRole("radio", { name: "B" })).toHaveAttribute("data-option", "beta");
      expect(screen.getByRole("radio", { name: "A" })).not.toHaveAttribute("data-option");
    });

    it("gives a radio its title", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" titles={{ b: "The second mode" }} onChange={() => {}} />);

      expect(screen.getByRole("radio", { name: "B" })).toHaveAttribute("title", "The second mode");
      expect(screen.getByRole("radio", { name: "A" })).not.toHaveAttribute("title");
    });

    it("adds the given class name to the group", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" className="toolbar-switch" onChange={() => {}} />);

      expect(screen.getByRole("radiogroup", { name: "Mode" })).toHaveClass("toolbar-switch");
    });

    it("disables every radio when disabled", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" disabled onChange={() => {}} />);

      expect(screen.getByRole("radio", { name: "A" })).toBeDisabled();
      expect(screen.getByRole("radio", { name: "B" })).toBeDisabled();
    });

    it("disables only the radios of the disabled options", () => {
      render(<SegmentedControl label="Mode" options={["a", "b", "c"] as const} value="a" disabledOptions={["b"]} onChange={() => {}} />);

      expect(screen.getByRole("radio", { name: "A" })).toBeEnabled();
      expect(screen.getByRole("radio", { name: "B" })).toBeDisabled();
      expect(screen.getByRole("radio", { name: "C" })).toBeEnabled();
    });

    it("leaves the radios enabled by default", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" onChange={() => {}} />);

      expect(screen.getByRole("radio", { name: "A" })).toBeEnabled();
    });
  });

  describe("Tab order", () => {
    it("puts only the chosen option in the Tab order", () => {
      render(<SegmentedControl label="Room" options={ROOMS} value="garden" onChange={() => {}} />);

      expect(screen.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([-1, -1, 0, -1]);
    });

    it("puts the first enabled option in the Tab order while the chosen one is disabled", () => {
      render(<SegmentedControl label="Room" options={ROOMS} value="attic" disabledOptions={["attic"]} onChange={() => {}} />);

      expect(screen.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([-1, 0, -1, -1]);
    });

    it("puts the first enabled option in the Tab order when none is chosen and the first is disabled", () => {
      render(<SegmentedControl label="Room" options={ROOMS} value={null} disabledOptions={["attic"]} onChange={() => {}} />);

      expect(screen.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([-1, 0, -1, -1]);
    });

    it("puts only the first option in the Tab order when none is chosen", () => {
      render(<SegmentedControl label="Room" options={ROOMS} value={null} onChange={() => {}} />);

      expect(screen.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([0, -1, -1, -1]);
    });

    it("is one Tab stop that lands on the chosen option", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button type="button">Before</button>
          <SegmentedControl label="Room" options={ROOMS} value="cellar" onChange={() => {}} />
          <button type="button">After</button>
        </>,
      );

      await user.tab();
      await user.tab();
      expect(screen.getByRole("radio", { name: "Cellar" })).toHaveFocus();

      await user.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });
  });

  describe("arrow keys", () => {
    it("focuses and chooses the next option on ArrowRight", async () => {
      const user = userEvent.setup();
      render(<RoomsHarness initial="attic" />);
      screen.getByRole("radio", { name: "Attic" }).focus();

      await user.keyboard("{ArrowRight}");

      expect(screen.getByRole("radio", { name: "Cellar" })).toHaveFocus();
      expect(screen.getByText("Asked for: cellar")).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: "Cellar" })).toBeChecked();
      expect(screen.getByRole("radio", { name: "Attic" })).not.toBeChecked();
    });

    it("focuses and chooses the previous option on ArrowLeft", async () => {
      const user = userEvent.setup();
      render(<RoomsHarness initial="garden" />);
      screen.getByRole("radio", { name: "Garden" }).focus();

      await user.keyboard("{ArrowLeft}");

      expect(screen.getByRole("radio", { name: "Cellar" })).toHaveFocus();
      expect(screen.getByText("Asked for: cellar")).toBeInTheDocument();
    });

    it("wraps from the last option to the first", async () => {
      const user = userEvent.setup();
      render(<RoomsHarness initial="porch" />);
      screen.getByRole("radio", { name: "Porch" }).focus();

      await user.keyboard("{ArrowRight}");

      expect(screen.getByRole("radio", { name: "Attic" })).toHaveFocus();
      expect(screen.getByText("Asked for: attic")).toBeInTheDocument();
    });

    it("wraps from the first option to the last", async () => {
      const user = userEvent.setup();
      render(<RoomsHarness initial="attic" />);
      screen.getByRole("radio", { name: "Attic" }).focus();

      await user.keyboard("{ArrowLeft}");

      expect(screen.getByRole("radio", { name: "Porch" })).toHaveFocus();
      expect(screen.getByText("Asked for: porch")).toBeInTheDocument();
    });

    it("skips a disabled option", async () => {
      const user = userEvent.setup();
      render(<RoomsHarness initial="attic" disabledOptions={["cellar"]} />);
      screen.getByRole("radio", { name: "Attic" }).focus();

      await user.keyboard("{ArrowRight}");

      expect(screen.getByRole("radio", { name: "Garden" })).toHaveFocus();
      expect(screen.getByText("Asked for: garden")).toBeInTheDocument();
    });

    it("skips a disabled option when wrapping", async () => {
      const user = userEvent.setup();
      render(<RoomsHarness initial="garden" disabledOptions={["porch", "attic"]} />);
      screen.getByRole("radio", { name: "Garden" }).focus();

      await user.keyboard("{ArrowRight}");

      expect(screen.getByRole("radio", { name: "Cellar" })).toHaveFocus();
      expect(screen.getByText("Asked for: cellar")).toBeInTheDocument();
    });
  });

  describe("keepFocus", () => {
    it("takes the radios out of the Tab order and keeps a press from moving the focus", async () => {
      render(
        <>
          <input aria-label="Filter" />
          <SegmentedControl label="Mode" options={["a", "b"] as const} value="a" keepFocus onChange={() => {}} />
        </>,
      );
      const field = screen.getByRole("textbox", { name: "Filter" });
      field.focus();

      expect(screen.getByRole("radio", { name: "A" })).toHaveAttribute("tabindex", "-1");
      expect(screen.getByRole("radio", { name: "B" })).toHaveAttribute("tabindex", "-1");
      expect(fireEvent.mouseDown(screen.getByRole("radio", { name: "B" }))).toBe(false);
      await userEvent.click(screen.getByRole("radio", { name: "B" }));
      expect(field).toHaveFocus();
    });

    it("leaves no option tabbable, chosen or not", () => {
      const { unmount } = render(<RoomsHarness initial="garden" keepFocus />);
      expect(screen.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([-1, -1, -1, -1]);
      unmount();

      render(<RoomsHarness initial={null} keepFocus />);
      expect(screen.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([-1, -1, -1, -1]);
    });

    it("still hands the clicked option to the app", async () => {
      function Kept() {
        const [asked, setAsked] = useState("nothing");
        return (
          <>
            <SegmentedControl label="Mode" options={["a", "b"] as const} value="a" keepFocus onChange={setAsked} />
            <p>Asked for: {asked}</p>
          </>
        );
      }
      render(<Kept />);

      await userEvent.click(screen.getByRole("radio", { name: "B" }));

      expect(screen.getByText("Asked for: b")).toBeInTheDocument();
    });

    it("lets a press take the focus without keepFocus", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" onChange={() => {}} />);

      expect(fireEvent.mouseDown(screen.getByRole("radio", { name: "B" }))).toBe(true);
    });
  });

  describe("choosing", () => {
    it("hands the clicked option to the app and checks its radio once the app follows", async () => {
      render(<Harness />);

      await userEvent.click(screen.getByRole("radio", { name: "Scoped" }));

      expect(screen.getByText("Asked for: scoped")).toBeInTheDocument();
      expect(checked()).toEqual(["false", "true"]);
    });

    it("hands the option over again when the checked radio is clicked", async () => {
      render(<Harness initial="scoped" />);

      await userEvent.click(screen.getByRole("radio", { name: "Scoped" }));
      await userEvent.click(screen.getByRole("radio", { name: "Scoped" }));

      expect(screen.getByText("Asked for: scoped, scoped")).toBeInTheDocument();
      expect(checked()).toEqual(["false", "true"]);
    });

    it("keeps checking what the app says when the app does not follow", async () => {
      render(<Harness pinned />);

      await userEvent.click(screen.getByRole("radio", { name: "Scoped" }));

      expect(screen.getByText("Asked for: scoped")).toBeInTheDocument();
      expect(checked()).toEqual(["true", "false"]);
    });

    it("hands nothing over for a disabled option and still hands over the others", async () => {
      function Partly() {
        const [asked, setAsked] = useState("nothing");
        return (
          <>
            <SegmentedControl label="Mode" options={["a", "b", "c"] as const} value="a" disabledOptions={["b"]} onChange={setAsked} />
            <p>Asked for: {asked}</p>
          </>
        );
      }
      render(<Partly />);

      await userEvent.click(screen.getByRole("radio", { name: "B" }));
      expect(screen.getByText("Asked for: nothing")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("radio", { name: "C" }));
      expect(screen.getByText("Asked for: c")).toBeInTheDocument();
    });

    it("hands nothing over while disabled", async () => {
      function Disabled() {
        const [asked, setAsked] = useState("nothing");
        return (
          <>
            <SegmentedControl label="Mode" options={["a", "b"] as const} value="a" disabled onChange={setAsked} />
            <p>Asked for: {asked}</p>
          </>
        );
      }
      render(<Disabled />);

      await userEvent.click(screen.getByRole("radio", { name: "B" }));

      expect(screen.getByText("Asked for: nothing")).toBeInTheDocument();
    });
  });
});
