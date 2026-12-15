import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { PanelCaption, PanelInput, PanelList, PanelOption } from "../index";

function Harness({ keepFocus }: { keepFocus?: boolean }) {
  const [chosen, setChosen] = useState("nothing");
  return (
    <>
      <PanelInput aria-label="Filter" />
      <PanelList aria-label="Projects">
        <PanelCaption>Recent</PanelCaption>
        <PanelOption selected keepFocus={keepFocus} onClick={() => setChosen("Garden shed")}>
          Garden shed
        </PanelOption>
        <PanelOption selected={false} keepFocus={keepFocus} onClick={() => setChosen("Boat repair")}>
          Boat repair
        </PanelOption>
      </PanelList>
      <p>Chosen: {chosen}</p>
    </>
  );
}

describe("PanelList", () => {
  it("is a listbox", () => {
    render(<PanelList aria-label="Projects" />);

    expect(screen.getByRole("listbox", { name: "Projects" })).toBeInTheDocument();
  });

  it("merges the given class name with its own", () => {
    render(<PanelList aria-label="Projects" className="mine" />);

    const list = screen.getByRole("listbox", { name: "Projects" });
    expect(list).toHaveClass("mine");
    expect(list.className).not.toBe("mine");
  });

  describe("highlight", () => {
    it("sets the palette highlight on the list", () => {
      render(<PanelList aria-label="Projects" highlight="var(--demo-tint)" />);

      expect(screen.getByRole("listbox", { name: "Projects" }).style.getPropertyValue("--palette-highlight")).toBe("var(--demo-tint)");
    });

    it("keeps a style the app passes beside the highlight", () => {
      render(<PanelList aria-label="Projects" highlight="var(--demo-tint)" style={{ maxHeight: "120px" }} />);

      const list = screen.getByRole("listbox", { name: "Projects" });
      expect(list.style.maxHeight).toBe("120px");
      expect(list.style.getPropertyValue("--palette-highlight")).toBe("var(--demo-tint)");
    });

    it("sets no highlight without one and keeps the passed style", () => {
      render(<PanelList aria-label="Projects" style={{ maxHeight: "120px" }} />);

      const list = screen.getByRole("listbox", { name: "Projects" });
      expect(list.style.getPropertyValue("--palette-highlight")).toBe("");
      expect(list.style.maxHeight).toBe("120px");
    });
  });
});

describe("PanelOption", () => {
  it("is an option that is selected when highlighted", () => {
    render(
      <PanelList>
        <PanelOption selected>Garden shed</PanelOption>
        <PanelOption selected={false}>Boat repair</PanelOption>
      </PanelList>,
    );

    expect(screen.getByRole("option", { name: "Garden shed" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: "Boat repair" })).toHaveAttribute("aria-selected", "false");
  });

  it("hands a click to the app", async () => {
    render(<Harness />);

    await userEvent.click(screen.getByRole("option", { name: "Boat repair" }));

    expect(screen.getByText("Chosen: Boat repair")).toBeInTheDocument();
  });

  describe("focus", () => {
    it("leaves the focus in the field when pressed", async () => {
      render(<Harness />);
      const field = screen.getByRole("textbox", { name: "Filter" });
      field.focus();

      await userEvent.click(screen.getByRole("option", { name: "Boat repair" }));

      expect(field).toHaveFocus();
    });

    it("prevents the default of a mousedown by default", () => {
      render(<Harness />);

      expect(fireEvent.mouseDown(screen.getByRole("option", { name: "Boat repair" }))).toBe(false);
    });

    it("does not prevent the default of a mousedown with keepFocus off", () => {
      render(<Harness keepFocus={false} />);

      expect(fireEvent.mouseDown(screen.getByRole("option", { name: "Boat repair" }))).toBe(true);
    });

    it("still calls the app's onMouseDown", () => {
      const onMouseDown = vi.fn();
      render(
        <PanelList>
          <PanelOption selected onMouseDown={onMouseDown}>
            Garden shed
          </PanelOption>
        </PanelList>,
      );

      fireEvent.mouseDown(screen.getByRole("option", { name: "Garden shed" }));

      expect(onMouseDown).toHaveBeenCalled();
    });

    it("still calls the app's onMouseDown with keepFocus off", () => {
      const onMouseDown = vi.fn();
      render(
        <PanelList>
          <PanelOption selected keepFocus={false} onMouseDown={onMouseDown}>
            Garden shed
          </PanelOption>
        </PanelList>,
      );

      fireEvent.mouseDown(screen.getByRole("option", { name: "Garden shed" }));

      expect(onMouseDown).toHaveBeenCalled();
    });
  });

  describe("lead", () => {
    it("renders the lead before the text", () => {
      render(
        <PanelList>
          <PanelOption selected lead="⌘1">
            Garden shed
          </PanelOption>
        </PanelList>,
      );

      const option = screen.getByRole("option");
      const lead = screen.getByText("⌘1");
      expect(option).toContainElement(lead);
      expect(option.textContent).toBe("⌘1Garden shed");
    });

    it("keeps an empty slot for a null lead", () => {
      render(
        <PanelList>
          <PanelOption selected lead={null}>
            Garden shed
          </PanelOption>
          <PanelOption selected={false}>Boat repair</PanelOption>
        </PanelList>,
      );

      const [withSlot, withoutSlot] = screen.getAllByRole("option");
      expect(withSlot.children).toHaveLength(1);
      expect(withSlot.children[0]).toBeEmptyDOMElement();
      expect(withoutSlot.children).toHaveLength(0);
    });

    it("renders no slot when there is no lead", () => {
      render(
        <PanelList>
          <PanelOption selected>Garden shed</PanelOption>
        </PanelList>,
      );

      expect(screen.getByRole("option").children).toHaveLength(0);
    });

    it("marks the lead as muted by default and as secondary on request", () => {
      render(
        <PanelList>
          <PanelOption selected lead="Done">
            Garden shed
          </PanelOption>
          <PanelOption selected={false} lead="Open" leadTone="secondary">
            Boat repair
          </PanelOption>
        </PanelList>,
      );

      expect(screen.getByText("Done")).toHaveAttribute("data-tone", "muted");
      expect(screen.getByText("Open")).toHaveAttribute("data-tone", "secondary");
    });
  });

  describe("keys", () => {
    it("renders the key text before the lead and the children", () => {
      render(
        <PanelList>
          <PanelOption selected keys="⌘1" lead="●">
            Garden shed
          </PanelOption>
        </PanelList>,
      );

      expect(screen.getByRole("option").textContent).toBe("⌘1●Garden shed");
    });

    it("keeps an empty key column for an empty string", () => {
      render(
        <PanelList>
          <PanelOption selected keys="">
            Garden shed
          </PanelOption>
        </PanelList>,
      );

      const option = screen.getByRole("option");
      expect(option.children).toHaveLength(1);
      expect(option.children[0]).toBeEmptyDOMElement();
    });

    it("renders no key column without keys", () => {
      render(
        <PanelList>
          <PanelOption selected>Garden shed</PanelOption>
        </PanelList>,
      );

      expect(screen.getByRole("option").children).toHaveLength(0);
    });

    it("gives the column a narrow variant with narrowKeys", () => {
      render(
        <PanelList>
          <PanelOption selected keys="1" narrowKeys>
            Garden shed
          </PanelOption>
          <PanelOption selected={false} keys="2">
            Boat repair
          </PanelOption>
        </PanelList>,
      );

      expect(screen.getByText("1")).toHaveClass("panel__keys--narrow");
      expect(screen.getByText("2")).not.toHaveClass("panel__keys--narrow");
    });
  });
});

describe("PanelCaption", () => {
  it("shows its text with the presentation role", () => {
    render(
      <PanelList>
        <PanelCaption>Recent</PanelCaption>
      </PanelList>,
    );

    const caption = screen.getByText("Recent");
    expect(caption).toHaveAttribute("role", "presentation");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });
});
