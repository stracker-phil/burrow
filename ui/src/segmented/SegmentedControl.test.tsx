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

const pressed = () => screen.getAllByRole("button").map((b) => b.getAttribute("aria-pressed"));

describe("SegmentedControl", () => {
  describe("rendering", () => {
    it("is a group named by its label with a button per option", () => {
      render(<SegmentedControl label="Token kind" options={KINDS} value="classic" onChange={() => {}} />);

      const group = screen.getByRole("group", { name: "Token kind" });
      expect(group).toBeInTheDocument();
      expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Classic", "Scoped"]);
    });

    it("presses the button of the current value", () => {
      render(<SegmentedControl label="Token kind" options={KINDS} value="scoped" onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "Scoped" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Classic" })).toHaveAttribute("aria-pressed", "false");
    });

    it("presses none for a null value", () => {
      render(<SegmentedControl label="Token kind" options={KINDS} value={null} onChange={() => {}} />);

      expect(pressed()).toEqual(["false", "false"]);
    });

    it("reads the given labels instead of the capitalized options", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" labels={{ a: "Alpha" }} onChange={() => {}} />);

      expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Alpha", "B"]);
    });

    it("renders a label that is a React node inside its button", () => {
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

      const button = screen.getByRole("button", { name: /Alpha/ });
      expect(within(button).getByText("⌘1").tagName).toBe("KBD");
      expect(screen.getByRole("button", { name: "B" })).toBeInTheDocument();
    });

    it("puts the data attributes it is given on the group", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" attributes={{ "data-switch": "mode" }} onChange={() => {}} />);

      expect(screen.getByRole("group", { name: "Mode" })).toHaveAttribute("data-switch", "mode");
    });

    it("puts an option's data attributes on its button only", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" optionAttributes={{ b: { "data-option": "beta" } }} onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "B" })).toHaveAttribute("data-option", "beta");
      expect(screen.getByRole("button", { name: "A" })).not.toHaveAttribute("data-option");
    });

    it("gives a button its title", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" titles={{ b: "The second mode" }} onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "B" })).toHaveAttribute("title", "The second mode");
      expect(screen.getByRole("button", { name: "A" })).not.toHaveAttribute("title");
    });

    it("adds the given class name to the group", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" className="toolbar-switch" onChange={() => {}} />);

      expect(screen.getByRole("group", { name: "Mode" })).toHaveClass("toolbar-switch");
    });

    it("disables every button when disabled", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" disabled onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "A" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "B" })).toBeDisabled();
    });

    it("disables only the buttons of the disabled options", () => {
      render(<SegmentedControl label="Mode" options={["a", "b", "c"] as const} value="a" disabledOptions={["b"]} onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "A" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "B" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "C" })).toBeEnabled();
    });

    it("leaves the buttons enabled by default", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "A" })).toBeEnabled();
    });
  });

  describe("keepFocus", () => {
    it("takes the buttons out of the Tab order and keeps a press from moving the focus", async () => {
      render(
        <>
          <input aria-label="Filter" />
          <SegmentedControl label="Mode" options={["a", "b"] as const} value="a" keepFocus onChange={() => {}} />
        </>,
      );
      const field = screen.getByRole("textbox", { name: "Filter" });
      field.focus();

      expect(screen.getByRole("button", { name: "A" })).toHaveAttribute("tabindex", "-1");
      expect(screen.getByRole("button", { name: "B" })).toHaveAttribute("tabindex", "-1");
      expect(fireEvent.mouseDown(screen.getByRole("button", { name: "B" }))).toBe(false);
      await userEvent.click(screen.getByRole("button", { name: "B" }));
      expect(field).toHaveFocus();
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

      await userEvent.click(screen.getByRole("button", { name: "B" }));

      expect(screen.getByText("Asked for: b")).toBeInTheDocument();
    });

    it("leaves the buttons tabbable and lets a press take the focus without it", () => {
      render(<SegmentedControl label="Mode" options={["a", "b"] as const} value="a" onChange={() => {}} />);

      expect(screen.getByRole("button", { name: "B" })).not.toHaveAttribute("tabindex");
      expect(fireEvent.mouseDown(screen.getByRole("button", { name: "B" }))).toBe(true);
    });
  });

  describe("choosing", () => {
    it("hands the clicked option to the app and presses its button once the app follows", async () => {
      render(<Harness />);

      await userEvent.click(screen.getByRole("button", { name: "Scoped" }));

      expect(screen.getByText("Asked for: scoped")).toBeInTheDocument();
      expect(pressed()).toEqual(["false", "true"]);
    });

    it("hands the option over again when the pressed button is clicked", async () => {
      render(<Harness initial="scoped" />);

      await userEvent.click(screen.getByRole("button", { name: "Scoped" }));
      await userEvent.click(screen.getByRole("button", { name: "Scoped" }));

      expect(screen.getByText("Asked for: scoped, scoped")).toBeInTheDocument();
      expect(pressed()).toEqual(["false", "true"]);
    });

    it("keeps pressing what the app says when the app does not follow", async () => {
      render(<Harness pinned />);

      await userEvent.click(screen.getByRole("button", { name: "Scoped" }));

      expect(screen.getByText("Asked for: scoped")).toBeInTheDocument();
      expect(pressed()).toEqual(["true", "false"]);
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

      await userEvent.click(screen.getByRole("button", { name: "B" }));
      expect(screen.getByText("Asked for: nothing")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "C" }));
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

      await userEvent.click(screen.getByRole("button", { name: "B" }));

      expect(screen.getByText("Asked for: nothing")).toBeInTheDocument();
    });
  });
});
