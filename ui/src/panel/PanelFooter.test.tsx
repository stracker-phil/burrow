import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PanelFooter, PanelHintItem, PanelInput } from "../index";

describe("PanelFooter", () => {
  it("shows the status", () => {
    render(<PanelFooter status="Saved" />);

    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("status")).not.toHaveAttribute("data-tone");
  });

  it("keeps the status region while there is nothing to say", () => {
    render(<PanelFooter />);

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("shows the error in the status region, announced assertively, in place of the status", () => {
    render(<PanelFooter status="Saved" error="Could not reach the disk" />);

    const region = screen.getByRole("status");
    expect(region).toHaveTextContent("Could not reach the disk");
    expect(region).toHaveAttribute("aria-live", "assertive");
    expect(region).toHaveAttribute("data-tone", "error");
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("puts the error into the same region the status was in", () => {
    const { rerender } = render(<PanelFooter status="Saved" />);
    const region = screen.getByRole("status");

    rerender(<PanelFooter status="Saved" error="Could not reach the disk" />);

    expect(screen.getByRole("status")).toBe(region);
    expect(region).toHaveTextContent("Could not reach the disk");
  });

  it("shows the status again for a null error", () => {
    render(<PanelFooter status="Saved" error={null} />);

    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("status")).not.toHaveAttribute("data-tone");
  });

  it("renders its children between the status and the hints", () => {
    render(
      <PanelFooter status="Saved" hints={[{ keys: ["esc"], label: "Close" }]}>
        <span>Prefix buttons</span>
      </PanelFooter>,
    );

    const order = [screen.getByText("Saved"), screen.getByText("Prefix buttons"), screen.getByText("Close")];
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows each hint's key caps and label", () => {
    render(
      <PanelFooter
        hints={[
          { keys: ["⌘", "L"], label: "Open log" },
          { keys: ["↑", "↓"], label: "Move" },
        ]}
      />,
    );

    expect(screen.getByText("⌘").tagName).toBe("KBD");
    expect(screen.getByText("L").tagName).toBe("KBD");
    expect(screen.getByText("↑").tagName).toBe("KBD");
    expect(screen.getByText("Open log")).toBeInTheDocument();
    expect(screen.getByText("Move")).toBeInTheDocument();
  });

  it("is a region the window can be dragged by", () => {
    render(<PanelFooter status="Saved" attributes={{ "data-footer": "main" }} />);

    const footer = screen.getByText("Saved").parentElement!;
    expect(footer).toHaveAttribute("data-tauri-drag-region");
    expect(footer).toHaveAttribute("data-footer", "main");
  });

  describe("a hint with onClick", () => {
    it("is a button named by its label that calls it", async () => {
      const onClick = vi.fn();
      render(<PanelFooter hints={[{ keys: ["⌘", "L"], label: "Open log", onClick }]} />);

      await userEvent.click(screen.getByRole("button", { name: "Open log" }));

      expect(onClick).toHaveBeenCalled();
    });

    it("leaves the focus in the field when pressed", async () => {
      render(
        <>
          <PanelInput aria-label="Filter" />
          <PanelFooter hints={[{ keys: ["⌘", "L"], label: "Open log", onClick: () => {} }]} />
        </>,
      );
      const field = screen.getByRole("textbox", { name: "Filter" });
      field.focus();

      await userEvent.click(screen.getByRole("button", { name: "Open log" }));

      expect(field).toHaveFocus();
    });

    it("does not call onClick while disabled", async () => {
      const onClick = vi.fn();
      render(<PanelFooter hints={[{ keys: ["⌘", "L"], label: "Open log", onClick, disabled: true }]} />);

      const hint = screen.getByRole("button", { name: "Open log" });
      await userEvent.click(hint);

      expect(hint).toBeDisabled();
      expect(onClick).not.toHaveBeenCalled();
    });
  });

  it("renders a hint without onClick as plain text, not a button", () => {
    render(<PanelFooter hints={[{ keys: ["esc"], label: "Close" }]} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("PanelHintItem", () => {
  it("renders caps and label on its own", () => {
    render(<PanelHintItem keys={["⌘", "K"]} label="Commands" />);

    expect(screen.getByText("⌘").tagName).toBe("KBD");
    expect(screen.getByText("K").tagName).toBe("KBD");
    expect(screen.getByText("Commands")).toBeInTheDocument();
  });
});
