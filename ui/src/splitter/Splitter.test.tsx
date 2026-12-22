import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Splitter, type SplitterProps } from "../index";

function renderSplitter(props: Partial<SplitterProps> = {}) {
  const onResize = vi.fn();
  const onCommit = vi.fn();
  const onReset = vi.fn();
  render(<Splitter axis="x" size={200} min={120} max={300} label="Sidebar width" onResize={onResize} onCommit={onCommit} onReset={onReset} {...props} />);
  return { onResize, onCommit, onReset };
}

const separator = () => screen.getByRole("separator", { name: "Sidebar width" });

/** jsdom's PointerEvent may drop coordinates, so these are MouseEvents with a pointer event's type. */
function pointer(type: "pointerdown" | "pointermove" | "pointerup", init: MouseEventInit = {}) {
  fireEvent(separator(), new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1, ...init }));
}

function drag(from: number, ...to: number[]) {
  pointer("pointerdown", { clientX: from, clientY: from });
  for (const at of to) pointer("pointermove", { clientX: at, clientY: at });
}

const release = () => pointer("pointerup");

describe("Splitter", () => {
  describe("semantics", () => {
    it("is a focusable separator named by its label with the size and its limits", () => {
      renderSplitter();

      expect(separator()).toHaveAttribute("tabindex", "0");
      expect(separator()).toHaveAttribute("aria-valuenow", "200");
      expect(separator()).toHaveAttribute("aria-valuemin", "120");
      expect(separator()).toHaveAttribute("aria-valuemax", "300");
    });

    it("is vertical for a width and horizontal for a height", () => {
      const { unmount } = render(<Splitter axis="x" size={200} min={120} max={300} label="Width" onResize={() => {}} onCommit={() => {}} />);
      expect(screen.getByRole("separator", { name: "Width" })).toHaveAttribute("aria-orientation", "vertical");
      unmount();

      render(<Splitter axis="y" size={200} min={120} max={300} label="Height" onResize={() => {}} onCommit={() => {}} />);

      expect(screen.getByRole("separator", { name: "Height" })).toHaveAttribute("aria-orientation", "horizontal");
    });

    it("follows the size it is given", () => {
      const { rerender } = render(<Splitter axis="x" size={200} min={120} max={300} label="Sidebar width" onResize={() => {}} onCommit={() => {}} />);

      rerender(<Splitter axis="x" size={240} min={120} max={300} label="Sidebar width" onResize={() => {}} onCommit={() => {}} />);

      expect(separator()).toHaveAttribute("aria-valuenow", "240");
    });
  });

  describe("attributes", () => {
    it("puts the data attributes it is given on the separator", () => {
      renderSplitter({ attributes: { "data-testid-hook": "sidebar-edge" } });

      expect(separator()).toHaveAttribute("data-testid-hook", "sidebar-edge");
    });

    it("keeps its own data-dragging over one the app gives while dragging", () => {
      renderSplitter({ attributes: { "data-dragging": "never" } });

      pointer("pointerdown", { clientX: 100, clientY: 100 });

      expect(separator()).toHaveAttribute("data-dragging", "true");
    });
  });

  describe("dragging", () => {
    it("hands the size under the pointer to onResize while it moves", async () => {
      const { onResize } = renderSplitter();

      drag(100, 130, 150);

      expect(onResize).toHaveBeenNthCalledWith(1, 230);
      expect(onResize).toHaveBeenLastCalledWith(250);
    });

    it("keeps the size inside the limits", async () => {
      const { onResize } = renderSplitter();

      drag(100, 900);
      expect(onResize).toHaveBeenLastCalledWith(300);
      pointer("pointermove", { clientX: -900, clientY: -900 });

      expect(onResize).toHaveBeenLastCalledWith(120);
    });

    it("commits the last size once when the pointer is released", async () => {
      const { onCommit } = renderSplitter();

      drag(100, 130, 150);
      expect(onCommit).not.toHaveBeenCalled();
      release();

      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit).toHaveBeenCalledWith(250);
    });

    it("commits nothing for a press without a move", async () => {
      const { onCommit, onResize } = renderSplitter();

      drag(100);
      release();

      expect(onResize).not.toHaveBeenCalled();
      expect(onCommit).not.toHaveBeenCalled();
    });

    it("commits a drag that came back to where it began", async () => {
      const { onCommit } = renderSplitter();

      drag(100, 160, 100);
      release();

      expect(onCommit).toHaveBeenCalledWith(200);
    });

    it("ignores a move with no button down", async () => {
      const { onResize } = renderSplitter();

      pointer("pointermove", { clientX: 130, clientY: 130 });

      expect(onResize).not.toHaveBeenCalled();
    });

    it("ends the drag and commits when a move comes with no button down", async () => {
      const { onCommit, onResize } = renderSplitter();
      drag(100, 130);

      pointer("pointermove", { clientX: 160, clientY: 160, buttons: 0 });
      pointer("pointermove", { clientX: 190, clientY: 190 });

      expect(onCommit).toHaveBeenCalledWith(230);
      expect(onResize).toHaveBeenLastCalledWith(230);
      expect(separator()).not.toHaveAttribute("data-dragging");
    });

    it("ends the drag and commits when the pointer capture is lost", async () => {
      const { onCommit } = renderSplitter();
      drag(100, 130);

      fireEvent(separator(), new MouseEvent("lostpointercapture", { bubbles: true }));

      expect(onCommit).toHaveBeenCalledWith(230);
      expect(separator()).not.toHaveAttribute("data-dragging");
    });

    it("does not start a drag with another button than the left one", async () => {
      const { onResize, onCommit } = renderSplitter();

      pointer("pointerdown", { button: 2, clientX: 100, clientY: 100 });
      pointer("pointermove", { clientX: 150, clientY: 150 });
      pointer("pointerup", { button: 2 });

      expect(onResize).not.toHaveBeenCalled();
      expect(onCommit).not.toHaveBeenCalled();
    });

    it("reads the vertical position for a height", async () => {
      const { onResize } = renderSplitter({ axis: "y" });

      pointer("pointerdown", { clientX: 0, clientY: 100 });
      pointer("pointermove", { clientX: 500, clientY: 120 });

      expect(onResize).toHaveBeenLastCalledWith(220);
    });

    it("inverts the direction when the pane lies after the edge", async () => {
      const { onResize, onCommit } = renderSplitter({ paneAfter: true });

      drag(100, 130);
      release();

      expect(onResize).toHaveBeenLastCalledWith(170);
      expect(onCommit).toHaveBeenCalledWith(170);
    });
  });

  describe("keys", () => {
    it.each([
      ["ArrowRight", 216],
      ["ArrowLeft", 184],
    ])("commits a step of 16 on %s for a width", async (key, size) => {
      const { onCommit } = renderSplitter();
      separator().focus();

      await userEvent.keyboard(`{${key}}`);

      expect(onCommit).toHaveBeenCalledWith(size);
    });

    it.each([
      ["ArrowDown", 216],
      ["ArrowUp", 184],
    ])("commits a step of 16 on %s for a height", async (key, size) => {
      const { onCommit } = renderSplitter({ axis: "y" });
      separator().focus();

      await userEvent.keyboard(`{${key}}`);

      expect(onCommit).toHaveBeenCalledWith(size);
    });

    it("inverts the steps when the pane lies after the edge", async () => {
      const { onCommit } = renderSplitter({ paneAfter: true });
      separator().focus();

      await userEvent.keyboard("{ArrowRight}");

      expect(onCommit).toHaveBeenCalledWith(184);
    });

    it("keeps a step inside the limits", async () => {
      const { onCommit } = renderSplitter({ size: 295 });
      separator().focus();

      await userEvent.keyboard("{ArrowRight}");

      expect(onCommit).toHaveBeenCalledWith(300);
    });

    it.each([
      ["Home", 120],
      ["End", 300],
    ])("commits the limit on %s", async (key, size) => {
      const { onCommit } = renderSplitter();
      separator().focus();

      await userEvent.keyboard(`{${key}}`);

      expect(onCommit).toHaveBeenCalledWith(size);
    });

    it("resizes live while an arrow is held and commits once when it is let go", () => {
      const { onCommit, onResize } = renderSplitter();
      fireEvent.keyDown(separator(), { key: "ArrowRight" });
      onCommit.mockClear();

      fireEvent.keyDown(separator(), { key: "ArrowRight", repeat: true });
      fireEvent.keyDown(separator(), { key: "ArrowRight", repeat: true });
      expect(onCommit).not.toHaveBeenCalled();
      expect(onResize).toHaveBeenLastCalledWith(216);
      fireEvent.keyUp(separator(), { key: "ArrowRight" });

      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit).toHaveBeenCalledWith(216);
    });

    it("leaves the arrows of the other axis alone", async () => {
      const { onCommit } = renderSplitter();
      separator().focus();

      await userEvent.keyboard("{ArrowUp}{ArrowDown}");

      expect(onCommit).not.toHaveBeenCalled();
    });
  });

  describe("resetting", () => {
    it("calls onReset on a double-click", async () => {
      const { onReset } = renderSplitter();

      await userEvent.dblClick(separator());

      expect(onReset).toHaveBeenCalled();
    });

    it("does nothing on a double-click without onReset", async () => {
      const { onCommit } = renderSplitter({ onReset: undefined });

      await userEvent.dblClick(separator());

      expect(onCommit).not.toHaveBeenCalled();
    });
  });
});
