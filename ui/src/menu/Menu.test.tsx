import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type MouseEvent } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  closeMenu,
  isMenuOpen,
  MenuHost,
  Modal,
  openContextMenu,
  openMenu,
  openOverlays,
  resetOverlays,
  shownMenu,
  useMenuOpenOn,
  type MenuAt,
  type MenuEntry,
  type MenuItem,
  type MenuHostProps,
  type MenuOptions,
} from "../index";

afterEach(() => {
  act(() => {
    closeMenu();
    resetOverlays();
  });
  vi.restoreAllMocks();
});

function show(entries: MenuEntry[], at: MenuAt = { x: 20, y: 30 }, label?: string, options?: MenuOptions) {
  act(() => openMenu(entries, at, label, options));
}

const NAMES = ["Archive", "Log", "Export", "Delete"] as const;

interface HarnessProps {
  entries?: (choose: (text: string) => void) => MenuEntry[];
  label?: string;
  options?: MenuOptions;
  host?: MenuHostProps;
}

/** A button that opens a menu whose rows report the chosen text on the page. */
function Harness({ entries, label = "Actions", options, host }: HarnessProps) {
  const [chosen, setChosen] = useState("nothing");
  const rows = entries?.(setChosen) ?? NAMES.map((text) => ({ text, run: () => setChosen(text), enabled: text !== "Log" }));
  return (
    <>
      <button type="button" onClick={(e) => openMenu(rows, e.currentTarget, label, options)}>
        Open
      </button>
      <button type="button" onClick={() => openMenu(rows, { x: 40, y: 60 }, label, options)}>
        Open at point
      </button>
      <button type="button">Elsewhere</button>
      <p>Chose {chosen}</p>
      <MenuHost {...host} />
    </>
  );
}

const opener = () => screen.getByRole("button", { name: "Open" });
const elsewhere = () => screen.getByRole("button", { name: "Elsewhere" });
const row = (name: string | RegExp) => screen.getByRole("menuitem", { name });
const radio = (name: string) => screen.getByRole("menuitemradio", { name });
const menu = () => screen.queryByRole("menu");
const shown = () => screen.getAllByRole("menuitem").map((r) => r.textContent);

describe("Menu", () => {
  describe("opening", () => {
    it("shows nothing until a menu is opened", () => {
      render(<MenuHost />);

      expect(menu()).not.toBeInTheDocument();
      expect(isMenuOpen()).toBe(false);
    });

    it("shows a menu named by its label with a row per item", async () => {
      render(<Harness />);

      await userEvent.click(opener());

      const panel = screen.getByRole("menu", { name: "Actions" });
      expect(within(panel).getAllByRole("menuitem").map((r) => r.textContent)).toEqual([...NAMES]);
      expect(isMenuOpen()).toBe(true);
    });

    it("names a menu opened without a label 'Menu'", () => {
      render(<MenuHost />);

      show([{ text: "Open" }]);

      expect(screen.getByRole("menu", { name: "Menu" })).toBeInTheDocument();
    });

    it("names a menu opened without a label with the host's own text", () => {
      render(<MenuHost texts={{ menu: "Menü" }} />);

      show([{ text: "Öffnen" }]);

      expect(screen.getByRole("menu", { name: "Menü" })).toBeInTheDocument();
    });

    it("prefers an explicit label to the host's text", () => {
      render(<MenuHost texts={{ menu: "Menü" }} />);

      show([{ text: "Öffnen" }], { x: 1, y: 2 }, "Aufgaben");

      expect(screen.getByRole("menu", { name: "Aufgaben" })).toBeInTheDocument();
      expect(screen.queryByRole("menu", { name: "Menü" })).not.toBeInTheDocument();
    });

    it("starts a button's menu on its first enabled row", async () => {
      render(<Harness entries={() => [{ text: "Archive", enabled: false }, { text: "Export" }, { text: "Delete" }]} />);

      await userEvent.click(opener());

      expect(row("Export")).toHaveFocus();
    });

    it("starts a button's menu on its checked row", async () => {
      render(<Harness entries={() => [{ text: "Light", checked: false }, { text: "Dark", checked: true }, { text: "Automatic", checked: false }]} />);

      await userEvent.click(opener());

      expect(radio("Dark")).toHaveFocus();
    });

    it("starts on the first enabled row when the checked row is disabled", async () => {
      render(
        <Harness
          entries={() => [
            { text: "Light", checked: false },
            { text: "Dark", checked: true, enabled: false },
          ]}
        />,
      );

      await userEvent.click(opener());

      expect(radio("Light")).toHaveFocus();
    });

    it("starts a context menu on no row", async () => {
      render(<Harness />);

      await userEvent.click(screen.getByRole("button", { name: "Open at point" }));

      expect(screen.getByRole("menu")).toHaveFocus();
    });

    it("moves a context menu onto its first row on the first ArrowDown", async () => {
      render(<Harness />);
      await userEvent.click(screen.getByRole("button", { name: "Open at point" }));

      await userEvent.keyboard("{ArrowDown}");

      expect(row("Archive")).toHaveFocus();
    });

    it("starts a context menu on its first enabled row when the host says it was opened from the keyboard", async () => {
      render(<Harness host={{ keyboardOpened: () => true }} />);

      await userEvent.click(screen.getByRole("button", { name: "Open at point" }));

      expect(row("Archive")).toHaveFocus();
    });

    it("starts a keyboard-opened context menu on its checked row", async () => {
      render(
        <Harness
          host={{ keyboardOpened: () => true }}
          entries={() => [
            { text: "Light", checked: false },
            { text: "Dark", checked: true },
          ]}
        />,
      );

      await userEvent.click(screen.getByRole("button", { name: "Open at point" }));

      expect(radio("Dark")).toHaveFocus();
    });

    it("starts a context menu on no row when the host says it was opened with the mouse", async () => {
      render(<Harness host={{ keyboardOpened: () => false }} />);

      await userEvent.click(screen.getByRole("button", { name: "Open at point" }));

      expect(screen.getByRole("menu")).toHaveFocus();
    });

    it("closes when opened again on the same element", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.click(opener());

      expect(menu()).not.toBeInTheDocument();
      expect(isMenuOpen()).toBe(false);
    });

    it("replaces an open menu with a new one", () => {
      render(<MenuHost />);
      show([{ text: "Rename" }], { x: 10, y: 10 }, "First");

      show([{ text: "Duplicate" }], { x: 30, y: 30 }, "Second");

      expect(screen.getAllByRole("menu")).toHaveLength(1);
      expect(screen.getByRole("menu", { name: "Second" })).toBeInTheDocument();
      expect(shown()).toEqual(["Duplicate"]);
    });

    it("opens a context menu at the mouse and keeps the native menu shut", () => {
      function Target() {
        return (
          <div role="note" onContextMenu={(e: MouseEvent) => openContextMenu(e, [{ text: "Rename" }], "Row actions")}>
            Row
          </div>
        );
      }
      render(
        <>
          <Target />
          <MenuHost />
        </>,
      );

      const notPrevented = fireEvent.contextMenu(screen.getByRole("note"), { clientX: 12, clientY: 18 });

      expect(notPrevented).toBe(false);
      expect(screen.getByRole("menu", { name: "Row actions" })).toBeInTheDocument();
    });

    it("keeps the native context menu shut on the menu itself", () => {
      render(<MenuHost />);
      show([{ text: "Rename" }]);

      const notPrevented = fireEvent.contextMenu(row("Rename"));

      expect(notPrevented).toBe(false);
    });
  });

  describe("rows", () => {
    it("shows plain rows as menu items", () => {
      render(<MenuHost />);

      show([{ text: "Open" }, { text: "Copy link" }]);

      expect(shown()).toEqual(["Open", "Copy link"]);
    });

    it("shows rows with a checked state as radio items", () => {
      render(<MenuHost />);

      show([
        { text: "List", checked: true },
        { text: "Board", checked: false },
      ]);

      expect(radio("List")).toHaveAttribute("aria-checked", "true");
      expect(radio("Board")).toHaveAttribute("aria-checked", "false");
      expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
    });

    it("shows toggle rows as checkbox items", () => {
      render(<MenuHost />);

      show([
        { text: "Show closed", checked: true, toggle: true },
        { text: "Show empty", checked: false, toggle: true },
      ]);

      expect(screen.getByRole("menuitemcheckbox", { name: "Show closed" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("menuitemcheckbox", { name: "Show empty" })).toHaveAttribute("aria-checked", "false");
    });

    it("leaves a plain row without a checked state", () => {
      render(<MenuHost />);

      show([{ text: "Open" }]);

      expect(row("Open")).not.toHaveAttribute("aria-checked");
    });

    it("reserves a check column in a menu with any choice row", () => {
      render(<MenuHost />);

      show([{ text: "Open" }, { text: "Dark", checked: true }]);

      expect(screen.getByRole("menu")).toHaveClass("menu--checks");
    });

    it("keeps a menu without choice rows free of the check column", () => {
      render(<MenuHost />);

      show([{ text: "Open" }, { text: "Copy link" }]);

      expect(screen.getByRole("menu")).not.toHaveClass("menu--checks");
    });

    it("marks a disabled row and leaves an enabled one unmarked", () => {
      render(<MenuHost />);

      show([{ text: "Delete", enabled: false }, { text: "Open" }]);

      expect(row("Delete")).toHaveAttribute("aria-disabled", "true");
      expect(row("Open")).not.toHaveAttribute("aria-disabled");
    });

    it("shows a destructive row as danger", () => {
      render(<MenuHost />);

      show([{ text: "Delete", danger: true }, { text: "Open" }]);

      expect(row("Delete")).toHaveClass("menu__item--danger");
      expect(row("Open")).not.toHaveClass("menu__item--danger");
    });

    it("shows a hint at the right of the row", () => {
      render(<MenuHost />);

      show([{ text: "Statement", hint: "⌘I" }]);

      expect(within(row(/Statement/)).getByText("⌘I")).toBeInTheDocument();
    });

    it("shows a detail as a second line of the row", () => {
      render(<MenuHost />);

      show([{ text: "Rename", detail: "Changes the title everywhere" }]);

      const rename = row(/Rename/);
      expect(within(rename).getByText("Rename")).toBeInTheDocument();
      expect(within(rename).getByText("Changes the title everywhere")).toBeInTheDocument();
    });

    it("gives a row its tooltip", () => {
      render(<MenuHost />);

      show([{ text: "Sync", title: "Needs a network connection" }]);

      expect(row("Sync")).toHaveAttribute("title", "Needs a network connection");
    });

    it("shows a row's icon", () => {
      render(<MenuHost />);

      show([{ text: "Favorite", icon: <span>★</span> }]);

      expect(within(row(/Favorite/)).getByText("★")).toBeInTheDocument();
    });

    it("draws a separator between rows", () => {
      render(<MenuHost />);

      show([{ text: "Open" }, "separator", { text: "Delete" }]);

      expect(screen.getAllByRole("separator")).toHaveLength(1);
    });

    it("groups the rows after a caption under the caption's name", () => {
      render(<MenuHost />);

      show([{ text: "Open" }, { caption: "Layout" }, { text: "List" }, { text: "Board" }]);

      const group = screen.getByRole("group", { name: "Layout" });
      expect(within(group).getAllByRole("menuitem").map((r) => r.textContent)).toEqual(["List", "Board"]);
      expect(within(group).queryByRole("menuitem", { name: "Open" })).not.toBeInTheDocument();
    });

    it("ends a caption's group at a separator", () => {
      render(<MenuHost />);

      show([{ caption: "Layout" }, { text: "List" }, "separator", { text: "Settings" }]);

      const group = screen.getByRole("group", { name: "Layout" });
      expect(within(group).getByRole("menuitem", { name: "List" })).toBeInTheDocument();
      expect(within(group).queryByRole("menuitem", { name: "Settings" })).not.toBeInTheDocument();
      expect(row("Settings")).toBeInTheDocument();
      expect(screen.getByRole("separator")).toBeInTheDocument();
    });

    it("marks a row with items as opening a menu", () => {
      render(<MenuHost />);

      show([{ text: "Open" }, { text: "Move to", items: [{ text: "Done" }] }]);

      expect(row("Move to")).toHaveAttribute("aria-haspopup", "menu");
      expect(row("Open")).not.toHaveAttribute("aria-haspopup");
    });
  });

  describe("keys", () => {
    it("moves down over the enabled rows, skipping the disabled one, and wraps to the first", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.keyboard("{ArrowDown}");
      expect(row("Export")).toHaveFocus();
      await userEvent.keyboard("{ArrowDown}");
      expect(row("Delete")).toHaveFocus();
      await userEvent.keyboard("{ArrowDown}");
      expect(row("Archive")).toHaveFocus();
    });

    it("moves up over the enabled rows and wraps to the last", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.keyboard("{ArrowUp}");
      expect(row("Delete")).toHaveFocus();
      await userEvent.keyboard("{ArrowUp}");
      expect(row("Export")).toHaveFocus();
    });

    it("jumps to the last enabled row on End and the first on Home", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.keyboard("{End}");
      expect(row("Delete")).toHaveFocus();
      await userEvent.keyboard("{Home}");
      expect(row("Archive")).toHaveFocus();
    });

    it("jumps to the next row starting with the typed letter, ignoring case, and wraps", async () => {
      render(<Harness entries={() => [{ text: "Archive" }, { text: "Export" }, { text: "Edit" }]} />);
      await userEvent.click(opener());

      await userEvent.keyboard("e");
      expect(row("Export")).toHaveFocus();
      await userEvent.keyboard("E");
      expect(row("Edit")).toHaveFocus();
      await userEvent.keyboard("e");
      expect(row("Export")).toHaveFocus();
    });

    it("skips a disabled row when jumping to a letter", async () => {
      render(<Harness entries={() => [{ text: "Copy" }, { text: "Cut", enabled: false }, { text: "Clear" }]} />);
      await userEvent.click(opener());

      await userEvent.keyboard("c");
      expect(row("Clear")).toHaveFocus();
      await userEvent.keyboard("c");
      expect(row("Copy")).toHaveFocus();
    });

    it("keeps the highlight when no row starts with the typed letter", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.keyboard("z");

      expect(row("Archive")).toHaveFocus();
    });

    it("does not jump to a letter typed with a modifier", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.keyboard("{Meta>}d{/Meta}");

      expect(row("Archive")).toHaveFocus();
    });

    it("swallows Tab and keeps the menu open", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      const notPrevented = fireEvent.keyDown(row("Archive"), { key: "Tab" });

      expect(notPrevented).toBe(false);
      expect(row("Archive")).toHaveFocus();
    });

    it.each([["{Enter}"], [" "]])("chooses the highlighted row on %j", async (key) => {
      render(<Harness />);
      await userEvent.click(opener());
      await userEvent.keyboard("{ArrowDown}");

      await userEvent.keyboard(key);

      expect(screen.getByText("Chose Export")).toBeInTheDocument();
      expect(menu()).not.toBeInTheDocument();
    });

    it("prevents the next Space keyup once after Space chose a row", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      fireEvent.keyDown(row("Archive"), { key: " " });

      expect(fireEvent.keyUp(document.body, { key: " " })).toBe(false);
      expect(fireEvent.keyUp(document.body, { key: " " })).toBe(true);
    });

    it("does not press the button again when Space is released after choosing", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.keyboard(" ");

      expect(screen.getByText("Chose Archive")).toBeInTheDocument();
      expect(menu()).not.toBeInTheDocument();
    });

    it.each([["ArrowDown"], ["ArrowUp"], ["End"], ["Enter"], [" "], ["d"]])("ignores %j while an input method is composing", (key) => {
      render(<Harness />);
      fireEvent.click(opener());

      fireEvent.keyDown(row("Archive"), { key, isComposing: true });

      expect(row("Archive")).toHaveFocus();
      expect(screen.getByText("Chose nothing")).toBeInTheDocument();
      expect(menu()).toBeInTheDocument();
    });

    it("chooses on the Enter after a composing one was ignored", async () => {
      render(<Harness />);
      await userEvent.click(opener());
      fireEvent.keyDown(row("Archive"), { key: "Enter", isComposing: true });

      await userEvent.keyboard("{Enter}");

      expect(screen.getByText("Chose Archive")).toBeInTheDocument();
    });

    it("highlights a hovered row for the keys", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.hover(row("Delete"));

      expect(row("Delete")).toHaveFocus();
    });

    it("does not highlight a hovered disabled row", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.hover(row("Log"));

      expect(row("Archive")).toHaveFocus();
    });
  });

  describe("choosing", () => {
    it("runs a clicked row and closes the menu", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.click(row("Export"));

      expect(screen.getByText("Chose Export")).toBeInTheDocument();
      expect(menu()).not.toBeInTheDocument();
      expect(isMenuOpen()).toBe(false);
    });

    it("does not choose a disabled row and stays open", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.click(row("Log"));

      expect(screen.getByText("Chose nothing")).toBeInTheDocument();
      expect(menu()).toBeInTheDocument();
    });

    it("returns the focus to the opener before the row runs", async () => {
      const focusedAtRun: (Element | null)[] = [];
      render(<Harness entries={() => [{ text: "Export", run: () => focusedAtRun.push(document.activeElement) }]} />);
      await userEvent.click(opener());

      await userEvent.click(row("Export"));

      expect(focusedAtRun).toEqual([opener()]);
    });

    it("leaves the focus where the row put it", async () => {
      render(<Harness entries={() => [{ text: "Export", run: () => elsewhere().focus() }]} />);
      await userEvent.click(opener());

      await userEvent.click(row("Export"));

      expect(elsewhere()).toHaveFocus();
    });

    it("returns the focus of a context menu to the element that had it", async () => {
      render(<Harness />);
      await userEvent.click(screen.getByRole("button", { name: "Open at point" }));

      await userEvent.click(row("Export"));

      expect(screen.getByRole("button", { name: "Open at point" })).toHaveFocus();
    });
  });

  describe("dismissing", () => {
    it.each([
      ["Escape", () => userEvent.keyboard("{Escape}")],
      ["a press outside", () => fireEvent.mouseDown(document.body)],
      ["a scroll outside", () => fireEvent.scroll(document)],
      ["the window losing focus", () => fireEvent.blur(window)],
      ["a resize", () => fireEvent(window, new Event("resize"))],
    ])("closes on %s and returns the focus to the opener", async (_name, dismiss) => {
      render(<Harness />);
      await userEvent.click(opener());

      await dismiss();

      expect(menu()).not.toBeInTheDocument();
      expect(isMenuOpen()).toBe(false);
      expect(opener()).toHaveFocus();
      expect(screen.getByText("Chose nothing")).toBeInTheDocument();
    });

    it("stays open when Escape comes while an input method is composing", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      fireEvent.keyDown(row("Archive"), { key: "Escape", isComposing: true });

      expect(menu()).toBeInTheDocument();
    });

    it("stays open on a press inside the menu", () => {
      render(<Harness />);
      fireEvent.click(opener());

      fireEvent.mouseDown(row("Archive"));

      expect(menu()).toBeInTheDocument();
    });

    it("leaves a press on its own button to the button", () => {
      render(<Harness />);
      fireEvent.click(opener());

      fireEvent.mouseDown(opener());

      expect(menu()).toBeInTheDocument();
    });

    it("stays open when the menu itself scrolls", () => {
      render(<Harness />);
      fireEvent.click(opener());

      fireEvent.scroll(screen.getByRole("menu"));

      expect(menu()).toBeInTheDocument();
    });

    it("lets a click on another control reach it and closes", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      await userEvent.click(elsewhere());

      expect(menu()).not.toBeInTheDocument();
    });

    it("closes through closeMenu", async () => {
      render(<Harness />);
      await userEvent.click(opener());

      act(() => closeMenu());

      expect(menu()).not.toBeInTheDocument();
      expect(opener()).toHaveFocus();
    });
  });

  describe("submenus", () => {
    const entries = (choose: (text: string) => void): MenuEntry[] => [
      { text: "Open", run: () => choose("Open") },
      { text: "Move to", items: [{ text: "Backlog", run: () => choose("Backlog") }, { text: "Done" }] },
    ];

    it("opens on ArrowRight with its first row focused", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());
      await userEvent.keyboard("{ArrowDown}");

      await userEvent.keyboard("{ArrowRight}");

      expect(screen.getByRole("menu", { name: "Move to" })).toBeInTheDocument();
      expect(row("Backlog")).toHaveFocus();
      expect(row("Move to")).toHaveAttribute("aria-expanded", "true");
    });

    it("opens on Enter", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());

      await userEvent.keyboard("{ArrowDown}{Enter}");

      expect(screen.getByRole("menu", { name: "Move to" })).toBeInTheDocument();
      expect(row("Backlog")).toHaveFocus();
    });

    it("opens when its row is hovered", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());

      await userEvent.hover(row("Move to"));

      expect(screen.getByRole("menu", { name: "Move to" })).toBeInTheDocument();
    });

    it("closes on hovering another row of its parent", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());
      await userEvent.hover(row("Move to"));

      await userEvent.hover(row("Open"));

      expect(screen.queryByRole("menu", { name: "Move to" })).not.toBeInTheDocument();
      expect(row("Move to")).toHaveAttribute("aria-expanded", "false");
    });

    it("does nothing on ArrowRight over a row without items", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());

      await userEvent.keyboard("{ArrowRight}");

      expect(screen.getAllByRole("menu")).toHaveLength(1);
      expect(row("Open")).toHaveFocus();
    });

    it("returns to the parent row on ArrowLeft", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());
      await userEvent.keyboard("{ArrowDown}{ArrowRight}");

      await userEvent.keyboard("{ArrowLeft}");

      expect(screen.queryByRole("menu", { name: "Move to" })).not.toBeInTheDocument();
      expect(screen.getByRole("menu", { name: "Actions" })).toBeInTheDocument();
      expect(row("Move to")).toHaveFocus();
    });

    it("keeps the top menu open on ArrowLeft", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());

      await userEvent.keyboard("{ArrowLeft}");

      expect(screen.getByRole("menu", { name: "Actions" })).toBeInTheDocument();
    });

    it("closes every menu and runs the row chosen in it, with the focus back on the opener", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());
      await userEvent.hover(row("Move to"));

      await userEvent.click(row("Backlog"));

      expect(screen.getByText("Chose Backlog")).toBeInTheDocument();
      expect(menu()).not.toBeInTheDocument();
      expect(opener()).toHaveFocus();
    });

    it("closes a hovered submenu when the arrow keys move on from its row", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());
      await userEvent.hover(row("Move to"));

      await userEvent.keyboard("{ArrowUp}");

      expect(screen.queryByRole("menu", { name: "Move to" })).not.toBeInTheDocument();
      expect(row("Move to")).toHaveAttribute("aria-expanded", "false");
      expect(row("Open")).toHaveFocus();
    });

    describe("in a menu with a search field", () => {
      const searching = { search: "Search actions" };

      it("takes the keys once Enter opened it", async () => {
        render(<Harness entries={entries} options={searching} />);
        await userEvent.click(opener());
        await userEvent.keyboard("{ArrowDown}{Enter}");

        await userEvent.keyboard("{ArrowDown}");

        expect(row("Done")).toHaveFocus();
      });

      it("chooses its row with Enter", async () => {
        render(<Harness entries={entries} options={searching} />);
        await userEvent.click(opener());

        await userEvent.keyboard("{ArrowDown}{Enter}{Enter}");

        expect(screen.getByText("Chose Backlog")).toBeInTheDocument();
      });
    });

    it("chooses a submenu row with the keyboard", async () => {
      render(<Harness entries={entries} />);
      await userEvent.click(opener());
      await userEvent.keyboard("{ArrowDown}{ArrowRight}{Enter}");

      expect(screen.getByText("Chose Backlog")).toBeInTheDocument();
      expect(menu()).not.toBeInTheDocument();
    });
  });

  describe("a row with disabled: true", () => {
    const rows = (choose: (text: string) => void): MenuEntry[] => [
      { text: "Archive", run: () => choose("Archive") },
      { text: "Log", disabled: true, run: () => choose("Log") },
      { text: "Export", run: () => choose("Export") },
    ];

    it("is marked aria-disabled and an enabled one is not", () => {
      render(<MenuHost />);

      show([{ text: "Delete", disabled: true }, { text: "Open" }]);

      expect(row("Delete")).toHaveAttribute("aria-disabled", "true");
      expect(row("Open")).not.toHaveAttribute("aria-disabled");
    });

    it("is not chosen by a click and the menu stays open", async () => {
      render(<Harness entries={rows} />);
      await userEvent.click(opener());

      await userEvent.click(row("Log"));

      expect(screen.getByText("Chose nothing")).toBeInTheDocument();
      expect(menu()).toBeInTheDocument();
    });

    it("is skipped by the arrow keys in both directions", async () => {
      render(<Harness entries={rows} />);
      await userEvent.click(opener());

      await userEvent.keyboard("{ArrowDown}");
      expect(row("Export")).toHaveFocus();
      await userEvent.keyboard("{ArrowUp}");
      expect(row("Archive")).toHaveFocus();
    });

    it("is not the row a button's menu starts on", async () => {
      render(<Harness entries={() => [{ text: "Archive", disabled: true }, { text: "Export" }]} />);

      await userEvent.click(opener());

      expect(row("Export")).toHaveFocus();
    });

    it("still behaves the same with the deprecated enabled: false", async () => {
      render(
        <Harness
          entries={(choose) => [
            { text: "Archive", run: () => choose("Archive") },
            { text: "Log", enabled: false, run: () => choose("Log") },
            { text: "Export", run: () => choose("Export") },
          ]}
        />,
      );
      await userEvent.click(opener());

      expect(row("Log")).toHaveAttribute("aria-disabled", "true");
      await userEvent.keyboard("{ArrowDown}");
      expect(row("Export")).toHaveFocus();
      await userEvent.click(row("Log"));
      expect(screen.getByText("Chose nothing")).toBeInTheDocument();
    });
  });

  describe("search", () => {
    const team: MenuEntry[] = [{ caption: "Team" }, { text: "Alex Morgan" }, { text: "Sam Lee" }, "separator", { text: "Unassigned" }];
    const showSearch = (entries: MenuEntry[] = team, at: MenuAt = { x: 20, y: 30 }) => show(entries, at, "People", { search: "Search people" });
    const field = () => screen.getByRole("textbox", { name: "Search people" });
    const active = (name: string) => expect(row(name)).toHaveAttribute("data-active", "true");

    it("opens with the field focused and named by the placeholder", () => {
      render(<MenuHost />);

      showSearch();

      expect(field()).toHaveFocus();
      expect(field()).toHaveAttribute("placeholder", "Search people");
    });

    it("names the highlighted row as the field's active descendant", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.keyboard("{ArrowDown}");

      expect(field()).toHaveAttribute("aria-activedescendant", row("Sam Lee").id);
    });

    it("opens a button's menu with the field focused too", () => {
      render(<Harness options={{ search: "Search people" }} />);

      fireEvent.click(opener());

      expect(field()).toHaveFocus();
    });

    it("highlights the first enabled row on opening", () => {
      render(<MenuHost />);

      showSearch([{ text: "Archived", enabled: false }, { text: "Alex Morgan" }, { text: "Sam Lee" }]);

      active("Alex Morgan");
      expect(row("Sam Lee")).not.toHaveAttribute("data-active");
    });

    it("highlights the checked row on opening", () => {
      render(<MenuHost />);

      show(
        [
          { text: "Light", checked: false },
          { text: "Dark", checked: true },
        ],
        { x: 5, y: 5 },
        "Theme",
        { search: "Search themes" },
      );

      expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute("data-active", "true");
    });

    it("has no field in a menu without search, where a letter jumps to a row", async () => {
      render(<Harness entries={() => team} />);
      await userEvent.click(opener());

      await userEvent.keyboard("s");

      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(row("Sam Lee")).toHaveFocus();
    });

    it("narrows the rows to those containing the typed text, ignoring case", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.type(field(), "SAM");

      expect(shown()).toEqual(["Sam Lee"]);
    });

    it("shows every row again once the field is cleared", async () => {
      render(<MenuHost />);
      showSearch();
      await userEvent.type(field(), "sam");

      await userEvent.clear(field());

      expect(shown()).toEqual(["Alex Morgan", "Sam Lee", "Unassigned"]);
    });

    it("types letters and spaces into the field instead of jumping to rows", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.keyboard("x m");

      expect(field()).toHaveValue("x m");
      expect(shown()).toEqual(["Alex Morgan"]);
    });

    it("keeps a caption while one of its rows matches", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.type(field(), "alex");

      expect(screen.getByRole("group", { name: "Team" })).toBeInTheDocument();
    });

    it("drops a caption none of whose rows match", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.type(field(), "unass");

      expect(shown()).toEqual(["Unassigned"]);
      expect(screen.queryByRole("group", { name: "Team" })).not.toBeInTheDocument();
    });

    it("keeps a separator only between remaining rows", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.type(field(), "unass");
      expect(screen.queryByRole("separator")).not.toBeInTheDocument();

      await userEvent.clear(field());
      await userEvent.type(field(), "e");
      expect(shown()).toEqual(["Alex Morgan", "Sam Lee", "Unassigned"]);
      expect(screen.getAllByRole("separator")).toHaveLength(1);
    });

    it("highlights the first matching enabled row while narrowing", async () => {
      render(<MenuHost />);
      showSearch([{ text: "Alpha", enabled: false }, { text: "Beta" }, { text: "Alps" }, { text: "Alder" }]);

      await userEvent.type(field(), "al");

      active("Alps");
      expect(row("Alder")).not.toHaveAttribute("data-active");
    });

    it("moves the highlight among the shown rows with the arrows while the field keeps the focus", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.keyboard("{ArrowDown}");
      active("Sam Lee");
      await userEvent.keyboard("{ArrowDown}");
      active("Unassigned");
      await userEvent.keyboard("{ArrowUp}");
      active("Sam Lee");
      expect(field()).toHaveFocus();
    });

    it("chooses the highlighted match on Enter", async () => {
      render(<Harness options={{ search: "Search people" }} entries={(choose) => [{ text: "Alex Morgan" }, { text: "Sam Lee", run: () => choose("Sam Lee") }, { text: "Sam Park" }]} />);
      await userEvent.click(opener());
      await userEvent.type(field(), "sam");

      await userEvent.keyboard("{Enter}");

      expect(screen.getByText("Chose Sam Lee")).toBeInTheDocument();
      expect(menu()).not.toBeInTheDocument();
    });

    it("ignores Enter while an input method is composing", async () => {
      render(<Harness options={{ search: "Search people" }} entries={(choose) => [{ text: "Alex Morgan" }, { text: "Sam Lee", run: () => choose("Sam Lee") }]} />);
      await userEvent.click(opener());
      await userEvent.type(field(), "sam");

      fireEvent.keyDown(field(), { key: "Enter", isComposing: true });

      expect(screen.getByText("Chose nothing")).toBeInTheDocument();
      expect(menu()).toBeInTheDocument();
    });

    it("keeps the menu open on Enter when nothing matches", async () => {
      render(<MenuHost />);
      showSearch();
      await userEvent.type(field(), "zzz");

      await userEvent.keyboard("{Enter}");

      expect(menu()).toBeInTheDocument();
    });

    it("says nothing matches, naming the typed text", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.type(field(), "zzz");

      expect(screen.getByText("No match for “zzz”")).toBeInTheDocument();
      expect(screen.queryAllByRole("menuitem")).toHaveLength(0);
    });

    it("names the typed text without surrounding spaces", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.type(field(), "  zzz ");

      expect(screen.getByText("No match for “zzz”")).toBeInTheDocument();
    });

    it("says it with the host's own text", async () => {
      render(<MenuHost texts={{ noMatch: (query) => `Nichts gefunden für „${query}“` }} />);
      showSearch();

      await userEvent.type(field(), "zzz");

      expect(screen.getByText("Nichts gefunden für „zzz“")).toBeInTheDocument();
    });

    it("removes the empty text once rows match again", async () => {
      render(<MenuHost />);
      showSearch();
      await userEvent.type(field(), "zzz");

      await userEvent.clear(field());

      expect(screen.queryByText(/No match for/)).not.toBeInTheDocument();
    });

    it("closes on Escape", async () => {
      render(<MenuHost />);
      showSearch();

      await userEvent.keyboard("{Escape}");

      expect(menu()).not.toBeInTheDocument();
    });

    it("keeps the width the panel opened with while the rows narrow", async () => {
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
        return 100 + 40 * this.querySelectorAll('[role="menuitem"]').length;
      });
      render(<MenuHost />);
      showSearch();
      expect(screen.getByRole("menu")).toHaveStyle({ width: "220px" });

      await userEvent.type(field(), "sam");

      expect(shown()).toEqual(["Sam Lee"]);
      expect(screen.getByRole("menu")).toHaveStyle({ width: "220px" });
    });
  });

  describe("row keys", () => {
    it("shows the key as macOS writes it and announces it as a shortcut", () => {
      render(<MenuHost />);
      show([{ text: "Delete", keys: "Mod+Backspace", run: () => {} }]);

      expect(row("Delete")).toHaveTextContent("⌘⌫");
      expect(row("Delete")).toHaveAttribute("aria-keyshortcuts", "Meta+Backspace");
    });

    it("names the row by its text alone", () => {
      render(<MenuHost />);
      show([{ text: "Delete", keys: "Mod+Backspace", run: () => {} }]);

      expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
    });

    it("keeps a hint in the row's name beside the key", () => {
      render(<MenuHost />);
      show([{ text: "Delete", hint: "Forever", keys: "Mod+Backspace", run: () => {} }]);

      expect(screen.getByRole("menuitem", { name: "Delete Forever" })).toBeInTheDocument();
    });

    it("shows no key and no shortcut announcement for a row without keys", () => {
      render(<MenuHost />);
      show([{ text: "Delete", run: () => {} }]);

      expect(row("Delete")).not.toHaveAttribute("aria-keyshortcuts");
      expect(row("Delete")).toHaveTextContent(/^Delete$/);
    });
  });

  describe("row attributes", () => {
    it("puts a row's data attributes on its button only", () => {
      render(<MenuHost />);

      show([{ text: "Archive", attributes: { "data-action": "archive" } }, { text: "Export" }]);

      expect(row("Archive")).toHaveAttribute("data-action", "archive");
      expect(row("Export")).not.toHaveAttribute("data-action");
    });

    it("keeps its own data-index over one the app gives", () => {
      render(<MenuHost />);

      show([{ text: "Archive" }, { text: "Export", attributes: { "data-index": "99" } }]);

      expect(row("Export")).toHaveAttribute("data-index", "1");
    });

    it("keeps its own data-active over one the app gives while the row is highlighted", async () => {
      render(<MenuHost />);
      show([{ text: "Archive", attributes: { "data-active": "never" } }]);

      await userEvent.hover(row("Archive"));

      expect(row("Archive")).toHaveAttribute("data-active", "true");
    });
  });

  describe("indent", () => {
    it("moves a row in by the levels it is given", () => {
      render(<MenuHost />);

      show([{ text: "Projects" }, { text: "Inbox", indent: 1 }, { text: "Drafts", indent: 2 }]);

      expect(row("Inbox").style.getPropertyValue("--menu-indent")).toBe("1");
      expect(row("Drafts").style.getPropertyValue("--menu-indent")).toBe("2");
    });

    it("leaves a row without an indent where it is", () => {
      render(<MenuHost />);

      show([{ text: "Projects" }, { text: "Inbox", indent: 1 }]);

      expect(row("Projects").style.getPropertyValue("--menu-indent")).toBe("");
    });
  });

  describe("mono", () => {
    it("shows the rows in the monospace font when asked", () => {
      render(<MenuHost />);

      show([{ text: "users" }, { text: "orders" }], { x: 20, y: 30 }, "Tables", { mono: true });

      expect(screen.getByRole("menu", { name: "Tables" })).toHaveClass("menu--mono");
    });

    it("keeps the default font without it", () => {
      render(<MenuHost />);

      show([{ text: "users" }], { x: 20, y: 30 }, "Tables");

      expect(screen.getByRole("menu", { name: "Tables" })).not.toHaveClass("menu--mono");
    });

    it("carries it into a submenu", () => {
      render(<MenuHost />);

      show([{ text: "public", items: [{ text: "users" }] }], { x: 20, y: 30 }, "Schemas", { mono: true });
      fireEvent.click(row("public"));

      expect(screen.getByRole("menu", { name: "public" })).toHaveClass("menu--mono");
    });
  });

  describe("useMenuOpenOn", () => {
    function Anchors() {
      const [first, setFirst] = useState<HTMLButtonElement | null>(null);
      const [second, setSecond] = useState<HTMLButtonElement | null>(null);
      const firstOpen = useMenuOpenOn(first);
      const secondOpen = useMenuOpenOn(second);
      return (
        <>
          <button ref={setFirst} type="button" onClick={(e) => openMenu([{ text: "Rename" }], e.currentTarget, "First menu")}>
            First
          </button>
          <button ref={setSecond} type="button" onClick={(e) => openMenu([{ text: "Rename" }], e.currentTarget, "Second menu")}>
            Second
          </button>
          <p>First {firstOpen ? "open" : "closed"}</p>
          <p>Second {secondOpen ? "open" : "closed"}</p>
          <MenuHost />
        </>
      );
    }

    it("is true only while that element's menu is open", async () => {
      render(<Anchors />);
      expect(screen.getByText("First closed")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "First" }));

      expect(screen.getByText("First open")).toBeInTheDocument();
      expect(screen.getByText("Second closed")).toBeInTheDocument();

      await userEvent.keyboard("{Escape}");

      expect(screen.getByText("First closed")).toBeInTheDocument();
    });

    it("moves to the element whose menu replaced the open one", async () => {
      render(<Anchors />);
      await userEvent.click(screen.getByRole("button", { name: "First" }));

      act(() => openMenu([{ text: "Rename" }], screen.getByRole("button", { name: "Second" }), "Second menu"));

      expect(screen.getByText("First closed")).toBeInTheDocument();
      expect(screen.getByText("Second open")).toBeInTheDocument();
    });
  });

  describe("with a motion time", () => {
    const panel = () => screen.getByRole("menu", { name: "Actions", hidden: true });

    beforeEach(() => {
      vi.useFakeTimers();
      document.documentElement.style.setProperty("--motion-base", "150ms");
    });

    afterEach(() => {
      document.documentElement.style.removeProperty("--motion-base");
      vi.useRealTimers();
    });

    it("keeps a closed menu marked leaving and inert until the time has passed, then removes it", async () => {
      render(<Harness />);
      fireEvent.click(opener());

      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

      expect(panel().parentElement).toHaveAttribute("data-leaving");
      expect(panel().parentElement).toHaveAttribute("inert");
      expect(isMenuOpen()).toBe(false);
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(panel()).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(screen.queryByRole("menu", { hidden: true })).not.toBeInTheDocument();
    });

    it("runs a chosen row at once and fades the menu out", async () => {
      render(<Harness />);
      fireEvent.click(opener());

      fireEvent.click(row("Export"));

      expect(screen.getByText("Chose Export")).toBeInTheDocument();
      expect(panel().parentElement).toHaveAttribute("data-leaving");
    });

    it("returns the focus to the opener when the menu starts to fade", async () => {
      render(<Harness />);
      fireEvent.click(opener());

      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

      expect(opener()).toHaveFocus();
    });

    it("shows a menu opened during the fade as a fresh one, not leaving", () => {
      render(<MenuHost />);
      show([{ text: "Rename" }], { x: 10, y: 10 }, "First");
      act(() => closeMenu());

      show([{ text: "Duplicate" }], { x: 30, y: 30 }, "Second");

      const next = screen.getByRole("menu", { name: "Second" });
      expect(next.parentElement).not.toHaveAttribute("data-leaving");
      expect(next.parentElement).not.toHaveAttribute("inert");
    });

    it("removes the menu at once when the stylesheet sets no motion time", async () => {
      document.documentElement.style.removeProperty("--motion-base");
      render(<Harness />);
      fireEvent.click(opener());

      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

      expect(screen.queryByRole("menu", { hidden: true })).not.toBeInTheDocument();
    });
  });

  describe("layering", () => {
    it("registers a menu overlay while a menu is open", async () => {
      render(<Harness />);
      expect(openOverlays().map((o) => o.kind)).not.toContain("menu");

      await userEvent.click(opener());
      expect(openOverlays().map((o) => o.kind)).toContain("menu");

      await userEvent.keyboard("{Escape}");
      expect(openOverlays().map((o) => o.kind)).not.toContain("menu");
    });

    describe("inside a sheet", () => {
      function SheetWithMenu() {
        const [open, setOpen] = useState(true);
        return (
          <>
            {open && (
              <Modal label="Settings" onClose={() => setOpen(false)}>
                <button type="button" onClick={(e) => openMenu([{ text: "Duplicate" }], e.currentTarget, "Sheet actions")}>
                  Actions
                </button>
              </Modal>
            )}
            <MenuHost />
          </>
        );
      }

      it("stacks the menu above the sheet", async () => {
        render(<SheetWithMenu />);

        await userEvent.click(screen.getByRole("button", { name: "Actions" }));

        expect(openOverlays().map((o) => o.kind)).toEqual(["sheet", "menu"]);
      });

      it("closes the menu on Escape and the sheet on the next Escape", async () => {
        render(<SheetWithMenu />);
        await userEvent.click(screen.getByRole("button", { name: "Actions" }));

        await userEvent.keyboard("{Escape}");

        expect(menu()).not.toBeInTheDocument();
        expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Actions" })).toHaveFocus();

        await userEvent.keyboard("{Escape}");

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });
  });
});

describe("shownMenu", () => {
  it("is null while no menu is open", () => {
    expect(shownMenu()).toBeNull();
  });

  it("returns the open menu's entries", () => {
    show([{ text: "Archive" }, "separator", { text: "Delete" }], { x: 20, y: 30 }, "Actions");

    expect(shownMenu()).toMatchObject({ entries: [{ text: "Archive" }, "separator", { text: "Delete" }], label: "Actions" });
  });

  it("runs a row through its entry", () => {
    const run = vi.fn();
    show([{ text: "Archive", run }]);

    act(() => (shownMenu()!.entries[0] as MenuItem).run!());

    expect(run).toHaveBeenCalled();
  });

  it("returns null after the menu is closed", () => {
    show([{ text: "Archive" }]);

    act(() => closeMenu());

    expect(shownMenu()).toBeNull();
  });
});
