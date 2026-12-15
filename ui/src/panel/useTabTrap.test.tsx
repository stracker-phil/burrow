import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTabTrap } from "../index";

function Page({ claimTab, scoped }: { claimTab?: boolean; scoped?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useTabTrap(scoped ? root : undefined);
  return (
    <>
      <button>Outside</button>
      <div ref={root}>
        <button onKeyDown={claimTab ? (e) => e.key === "Tab" && e.preventDefault() : undefined}>First</button>
        <button tabIndex={-1}>Skipped</button>
        <button disabled>Unavailable</button>
        <button>Second</button>
      </div>
    </>
  );
}

const button = (name: string) => screen.getByRole("button", { name });

describe("useTabTrap", () => {
  let rects: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // jsdom has no layout, so nothing counts as visible without this.
    rects = vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([new DOMRect()] as unknown as DOMRectList);
  });

  afterEach(() => rects.mockRestore());

  describe("within a root", () => {
    it("moves forward and wraps from the last stop to the first", async () => {
      render(<Page scoped />);
      button("First").focus();

      await userEvent.tab();
      expect(button("Second")).toHaveFocus();

      await userEvent.tab();
      expect(button("First")).toHaveFocus();
    });

    it("moves backwards with Shift+Tab and wraps from the first stop to the last", async () => {
      render(<Page scoped />);
      button("Second").focus();

      await userEvent.tab({ shift: true });
      expect(button("First")).toHaveFocus();

      await userEvent.tab({ shift: true });
      expect(button("Second")).toHaveFocus();
    });

    it("never leaves the root", async () => {
      render(<Page scoped />);
      button("Second").focus();

      await userEvent.tab();

      expect(button("Outside")).not.toHaveFocus();
    });

    it("starts at the first stop when the focus is outside the root", async () => {
      render(<Page scoped />);
      button("Outside").focus();

      await userEvent.tab();

      expect(button("First")).toHaveFocus();
    });

    it("starts at the last stop with Shift+Tab when the focus is outside the root", async () => {
      render(<Page scoped />);
      button("Outside").focus();

      await userEvent.tab({ shift: true });

      expect(button("Second")).toHaveFocus();
    });
  });

  describe("on the whole page", () => {
    it("wraps around the page in both directions", async () => {
      render(<Page />);
      button("Second").focus();

      await userEvent.tab();
      expect(button("Outside")).toHaveFocus();

      await userEvent.tab({ shift: true });
      expect(button("Second")).toHaveFocus();
    });
  });

  it("skips elements with tabindex -1 and disabled ones", async () => {
    render(<Page scoped />);
    button("First").focus();

    await userEvent.tab();

    expect(button("Second")).toHaveFocus();
  });

  it("skips elements that are not rendered", async () => {
    render(<Page scoped />);
    rects.mockImplementation(function (this: HTMLElement) {
      return (this.textContent === "Second" ? [] : [new DOMRect()]) as unknown as DOMRectList;
    });
    button("First").focus();

    await userEvent.tab();

    expect(button("First")).toHaveFocus();
  });

  it("leaves Tab to a view that prevents its default", async () => {
    render(<Page scoped claimTab />);
    button("First").focus();

    await userEvent.tab();

    expect(button("First")).toHaveFocus();
  });

  it("ignores Tab with ⌘ held", () => {
    render(<Page scoped />);
    button("First").focus();

    const notPrevented = fireEvent.keyDown(button("First"), { key: "Tab", metaKey: true });

    expect(notPrevented).toBe(true);
    expect(button("First")).toHaveFocus();
  });

  it("stops trapping once the component unmounts", () => {
    const { unmount } = render(<Page scoped />);
    unmount();

    expect(fireEvent.keyDown(document.body, { key: "Tab" })).toBe(true);
  });
});
