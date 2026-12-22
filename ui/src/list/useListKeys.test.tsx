import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetOverlays, useListKeys, useOverlay, type OverlayKind } from "../index";

interface Row {
  id: string;
  name: string;
}

const ROWS: Row[] = [
  { id: "apple", name: "Apple" },
  { id: "bazaar", name: "Bazaar" },
  { id: "bar", name: "Bar" },
  { id: "cedar", name: "Cedar" },
  { id: "elan", name: "Élan" },
];

const idOf = (row: Row) => row.id;
const textOf = (row: Row) => row.name;

function Harness({ rows = ROWS, initial = null, onEnter }: { rows?: Row[]; initial?: string | null; onEnter?: () => void }) {
  const list = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(initial);
  useListKeys({ list, rows, selected, idOf, textOf, select: (row) => setSelected(row.id), onEnter });
  return (
    <div>
      <div ref={list} role="listbox" aria-label="Plants" tabIndex={0}>
        {rows.map((row) => (
          <div key={row.id} role="option" aria-selected={row.id === selected}>
            {row.name}
          </div>
        ))}
      </div>
      <input aria-label="Filter" />
      <div role="dialog" aria-label="Details">
        <button>Close details</button>
      </div>
      <div role="menu" aria-label="Actions">
        <button role="menuitem">Rename</button>
      </div>
    </div>
  );
}

function NamedList({ name, rows = ROWS, primary }: { name: string; rows?: Row[]; primary?: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(rows[0].id);
  useListKeys({ list, rows, selected, idOf, textOf, select: (row) => setSelected(row.id), primary });
  return (
    <div ref={list} role="listbox" aria-label={name} tabIndex={0}>
      {rows.map((row) => (
        <div key={row.id} role="option" aria-selected={row.id === selected}>
          {row.name}
          <button tabIndex={-1}>Open {row.name}</button>
        </div>
      ))}
    </div>
  );
}

/** A sidebar and a detail list in one window; the sidebar re-renders on each click of its counter. */
function TwoLists() {
  const [clicks, setClicks] = useState(0);
  return (
    <div>
      <button onClick={() => setClicks(clicks + 1)}>Count {clicks}</button>
      <NamedList key="sidebar" name="Sidebar" rows={clicks % 2 ? [...ROWS] : ROWS} />
      <NamedList name="Detail" primary={false} />
    </div>
  );
}

const selectedIn = (name: string) => within(screen.getByRole("listbox", { name })).queryByRole("option", { selected: true })?.firstChild?.textContent ?? null;

function WithOverlay({ kind, active = true }: { kind: OverlayKind; active?: boolean }) {
  useOverlay(kind, undefined, active);
  return <Harness />;
}

const selectedName = () => screen.queryByRole("option", { selected: true })?.textContent ?? null;
const listbox = () => screen.getByRole("listbox", { name: "Plants" });

let user: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
});

afterEach(() => {
  vi.useRealTimers();
  resetOverlays();
});

describe("useListKeys", () => {
  describe("arrow keys", () => {
    it("moves the selection down and up one row", async () => {
      render(<Harness initial="bazaar" />);

      await user.keyboard("{ArrowDown}");
      expect(selectedName()).toBe("Bar");
      await user.keyboard("{ArrowUp}{ArrowUp}");

      expect(selectedName()).toBe("Apple");
    });

    it("stops at the last row going down", async () => {
      render(<Harness initial="cedar" />);

      await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");

      expect(selectedName()).toBe("Élan");
    });

    it("stops at the first row going up", async () => {
      render(<Harness initial="bazaar" />);

      await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");

      expect(selectedName()).toBe("Apple");
    });

    it.each(["{ArrowDown}", "{ArrowUp}"])("selects the first row with %s when nothing is selected", async (key) => {
      render(<Harness />);

      await user.keyboard(key);

      expect(selectedName()).toBe("Apple");
    });

    it("selects nothing and does not fail when the list is empty", async () => {
      render(<Harness rows={[]} />);

      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBeNull();
    });

    it("works while the focus is on the page body and moves the focus to the list", async () => {
      render(<Harness initial="apple" />);
      expect(document.body).toHaveFocus();

      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBe("Bazaar");
      expect(listbox()).toHaveFocus();
    });

    it("is ignored while typing in a text input", async () => {
      render(<Harness initial="apple" />);
      await user.click(screen.getByRole("textbox", { name: "Filter" }));

      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBe("Apple");
      expect(screen.getByRole("textbox", { name: "Filter" })).toHaveFocus();
    });

    it("is ignored while the focus is inside a dialog", async () => {
      render(<Harness initial="apple" />);
      screen.getByRole("button", { name: "Close details" }).focus();

      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBe("Apple");
    });

    it("is ignored while the focus is inside a menu", async () => {
      render(<Harness initial="apple" />);
      screen.getByRole("menuitem", { name: "Rename" }).focus();

      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBe("Apple");
    });

    it.each<OverlayKind>(["sheet", "popover"])("is ignored while a %s overlay is open", async (kind) => {
      render(<WithOverlay kind={kind} />);

      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBeNull();
    });

    it("works again once the overlay closes", async () => {
      const { rerender } = render(<WithOverlay kind="sheet" />);
      await user.keyboard("{ArrowDown}");
      expect(selectedName()).toBeNull();

      rerender(<WithOverlay kind="sheet" active={false} />);
      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBe("Apple");
    });

    it("still works while only a float overlay is showing", async () => {
      render(<WithOverlay kind="float" />);

      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBe("Apple");
    });

    it.each(["Meta", "Control", "Alt"])("is ignored with %s held", async (modifier) => {
      render(<Harness initial="apple" />);

      await user.keyboard(`{${modifier}>}{ArrowDown}{/${modifier}}`);

      expect(selectedName()).toBe("Apple");
    });

    it("is ignored when something else already handled the key", async () => {
      document.addEventListener("keydown", (e) => e.preventDefault(), { once: true });
      render(<Harness initial="apple" />);

      await user.keyboard("{ArrowDown}");

      expect(selectedName()).toBe("Apple");
    });
  });

  describe("type-ahead", () => {
    it("selects the first row starting with the letter when the list has the focus", async () => {
      render(<Harness />);
      await user.tab();

      await user.keyboard("c");

      expect(selectedName()).toBe("Cedar");
    });

    it("does nothing while the list does not have the focus", async () => {
      render(<Harness initial="apple" />);

      await user.keyboard("c");

      expect(selectedName()).toBe("Apple");
    });

    it("does not select while typing in the text input", async () => {
      render(<Harness initial="apple" />);
      await user.click(screen.getByRole("textbox", { name: "Filter" }));

      await user.keyboard("c");

      expect(selectedName()).toBe("Apple");
    });

    it("ignores case", async () => {
      render(<Harness />);
      await user.tab();

      await user.keyboard("{Shift>}C{/Shift}");

      expect(selectedName()).toBe("Cedar");
    });

    it("ignores accents so that e finds Élan", async () => {
      render(<Harness />);
      await user.tab();

      await user.keyboard("e");

      expect(selectedName()).toBe("Élan");
    });

    it("finds the next row after the selected one, not the selected one itself", async () => {
      render(<Harness initial="bazaar" />);
      await user.tab();

      await user.keyboard("b");

      expect(selectedName()).toBe("Bar");
    });

    it("wraps around to the start of the list", async () => {
      render(<Harness initial="bar" />);
      await user.tab();

      await user.keyboard("a");

      expect(selectedName()).toBe("Apple");
    });

    it("keeps the selection when no row starts with the letter", async () => {
      render(<Harness initial="apple" />);
      await user.tab();

      await user.keyboard("z");

      expect(selectedName()).toBe("Apple");
    });

    it("extends the prefix with letters typed in quick succession", async () => {
      render(<Harness />);
      await user.tab();

      await user.keyboard("b");
      expect(selectedName()).toBe("Bazaar");
      await user.keyboard("ar");

      expect(selectedName()).toBe("Bar");
    });

    it("starts a new prefix after a pause", async () => {
      render(<Harness />);
      await user.tab();

      await user.keyboard("b");
      expect(selectedName()).toBe("Bazaar");
      await vi.advanceTimersByTimeAsync(1500);
      await user.keyboard("a");

      expect(selectedName()).toBe("Apple");
    });

    it("does not treat Space as a letter", async () => {
      render(<Harness initial="bazaar" />);
      await user.tab();

      await user.keyboard(" ");

      expect(selectedName()).toBe("Bazaar");
    });

    it("is ignored with Meta held", async () => {
      render(<Harness initial="apple" />);
      await user.tab();

      await user.keyboard("{Meta>}c{/Meta}");

      expect(selectedName()).toBe("Apple");
    });

    it("is ignored while an overlay is open", async () => {
      render(<WithOverlay kind="popover" />);
      await user.tab();

      await user.keyboard("c");

      expect(selectedName()).toBeNull();
    });
  });

  describe("Enter", () => {
    it("runs onEnter while the list has the focus", async () => {
      const onEnter = vi.fn();
      render(<Harness initial="apple" onEnter={onEnter} />);
      await user.tab();

      await user.keyboard("{Enter}");

      expect(onEnter).toHaveBeenCalled();
    });

    it("does not run onEnter while the focus is elsewhere", async () => {
      const onEnter = vi.fn();
      render(<Harness initial="apple" onEnter={onEnter} />);

      await user.keyboard("{Enter}");

      expect(onEnter).not.toHaveBeenCalled();
    });

    it("does not run onEnter in the text input", async () => {
      const onEnter = vi.fn();
      render(<Harness initial="apple" onEnter={onEnter} />);
      await user.click(screen.getByRole("textbox", { name: "Filter" }));

      await user.keyboard("{Enter}");

      expect(onEnter).not.toHaveBeenCalled();
    });

    it("does not run onEnter with Shift held", async () => {
      const onEnter = vi.fn();
      render(<Harness initial="apple" onEnter={onEnter} />);
      await user.tab();

      await user.keyboard("{Shift>}{Enter}{/Shift}");

      expect(onEnter).not.toHaveBeenCalled();
    });

    it("does nothing without an onEnter", async () => {
      render(<Harness initial="apple" />);
      await user.tab();

      await user.keyboard("{Enter}");

      expect(selectedName()).toBe("Apple");
    });

    it("runs onEnter once for a held Return", async () => {
      const onEnter = vi.fn();
      render(<Harness initial="apple" onEnter={onEnter} />);
      await user.tab();

      fireEvent.keyDown(listbox(), { key: "Enter" });
      fireEvent.keyDown(listbox(), { key: "Enter", repeat: true });
      fireEvent.keyDown(listbox(), { key: "Enter", repeat: true });

      expect(onEnter).toHaveBeenCalledTimes(1);
    });

    it("is not triggered by Space", async () => {
      const onEnter = vi.fn();
      render(<Harness initial="apple" onEnter={onEnter} />);
      await user.tab();

      await user.keyboard(" ");

      expect(onEnter).not.toHaveBeenCalled();
    });
  });

  describe("two lists in one window", () => {
    it("moves only the list that holds the focus", async () => {
      render(<TwoLists />);
      screen.getByRole("listbox", { name: "Detail" }).focus();

      await user.keyboard("{ArrowDown}");

      expect(selectedIn("Detail")).toBe("Bazaar");
      expect(selectedIn("Sidebar")).toBe("Apple");
      expect(screen.getByRole("listbox", { name: "Detail" })).toHaveFocus();
    });

    it("keeps answering in the focused list after the other list re-renders", async () => {
      render(<TwoLists />);
      await user.click(screen.getByRole("button", { name: /Count/ }));
      screen.getByRole("listbox", { name: "Detail" }).focus();

      await user.keyboard("{ArrowDown}");
      await user.click(screen.getByRole("button", { name: /Count/ }));
      screen.getByRole("listbox", { name: "Detail" }).focus();
      await user.keyboard("{ArrowDown}");

      expect(selectedIn("Detail")).toBe("Bar");
      expect(selectedIn("Sidebar")).toBe("Apple");
    });

    it("moves the list whose row holds the focus", async () => {
      render(<TwoLists />);
      within(screen.getByRole("listbox", { name: "Detail" })).getByRole("button", { name: "Open Cedar" }).focus();

      await user.keyboard("{ArrowDown}");

      expect(selectedIn("Detail")).toBe("Bazaar");
      expect(selectedIn("Sidebar")).toBe("Apple");
    });

    it("leaves the keys outside every list to the primary list", async () => {
      render(<TwoLists />);
      screen.getByRole("button", { name: /Count/ }).focus();

      await user.keyboard("{ArrowDown}");

      expect(selectedIn("Sidebar")).toBe("Bazaar");
      expect(selectedIn("Detail")).toBe("Apple");
    });
  });
});
