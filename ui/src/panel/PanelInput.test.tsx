import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { PanelInput, PanelPrompt } from "../index";

function Harness({ autoFocus }: { autoFocus?: boolean }) {
  const [text, setText] = useState("");
  return (
    <>
      <PanelInput aria-label="Note" placeholder="Jot something down" value={text} onChange={(e) => setText(e.target.value)} autoFocus={autoFocus} />
      <p>Typed: {text || "nothing"}</p>
    </>
  );
}

describe("PanelInput", () => {
  it("takes the focus when it mounts", () => {
    render(<Harness />);

    expect(screen.getByRole("textbox", { name: "Note" })).toHaveFocus();
  });

  it("leaves the focus alone when autoFocus is off", () => {
    render(<Harness autoFocus={false} />);

    expect(screen.getByRole("textbox", { name: "Note" })).not.toHaveFocus();
  });

  it("passes the input props to the field", async () => {
    render(<Harness />);

    const field = screen.getByRole("textbox", { name: "Note" });
    expect(field).toHaveAttribute("placeholder", "Jot something down");
    await userEvent.keyboard("hello");

    expect(field).toHaveValue("hello");
    expect(screen.getByText("Typed: hello")).toBeInTheDocument();
  });

  it("renders the leading content before the field", () => {
    render(<PanelInput aria-label="Note" leading={<span>Scope: work</span>} />);

    const leading = screen.getByText("Scope: work");
    const field = screen.getByRole("textbox", { name: "Note" });
    expect(leading.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("renders the given icon before the field", () => {
    render(<PanelInput aria-label="Note" icon={<span>Pencil</span>} />);

    const icon = screen.getByText("Pencil");
    const field = screen.getByRole("textbox", { name: "Note" });
    expect(icon.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the data attributes on the row, not on the field", () => {
    render(<PanelInput aria-label="Note" attributes={{ "data-row": "notes" }} />);

    const field = screen.getByRole("textbox", { name: "Note" });
    expect(field.parentElement).toHaveAttribute("data-row", "notes");
    expect(field).not.toHaveAttribute("data-row");
  });
});

describe("PanelPrompt", () => {
  it("renders its children", () => {
    render(<PanelPrompt>What are you working on?</PanelPrompt>);

    expect(screen.getByText("What are you working on?")).toBeInTheDocument();
  });

  it("is a region the window can be dragged by", () => {
    render(<PanelPrompt>What are you working on?</PanelPrompt>);

    expect(screen.getByText("What are you working on?")).toHaveAttribute("data-tauri-drag-region");
  });
});
