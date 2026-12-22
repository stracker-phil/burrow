import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Modal,
  Palette,
  openOverlays,
  overlayTakesKeys,
  resetOverlays,
  useOverlay,
  type PaletteProps,
  type PaletteRow,
  type PaletteSection,
} from "../index";

afterEach(() => {
  resetOverlays();
});

const row = (id: string, title: string, extra: Partial<PaletteRow> = {}): PaletteRow => ({ id, title, ...extra });

const openProject = row("open", "Open project");
const renameProject = row("rename", "Rename project");
const archiveProject = row("archive", "Archive project");
const exportReport = row("export", "Export report");

const SECTIONS: PaletteSection[] = [{ caption: "Projects", rows: [openProject, renameProject, archiveProject, exportReport] }];

const plain = (...rows: PaletteRow[]): PaletteSection[] => [{ rows }];

interface HarnessProps extends Partial<Omit<PaletteProps, "query">> {
  initialQuery?: string;
  closeOnRun?: boolean;
  later?: (close: () => void) => ReactNode;
}

function Harness({ initialQuery = "", sections = SECTIONS, onQueryChange, onRun, onClose, closeOnRun = false, later, ...rest }: HarnessProps) {
  const [open, setOpen] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open palette
      </button>
      <button type="button">Elsewhere</button>
      <button type="button" onClick={() => setQuery("preset")}>
        Preset query
      </button>
      <button type="button" onClick={() => setShowLater(true)}>
        Show more
      </button>
      {showLater && later?.(() => setShowLater(false))}
      {open && (
        <Palette
          {...rest}
          query={query}
          sections={sections}
          onQueryChange={(next) => {
            setQuery(next);
            onQueryChange?.(next);
          }}
          onRun={(picked, event) => {
            onRun?.(picked, event);
            if (closeOnRun) setOpen(false);
          }}
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function Popover() {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay("popover", ref);
  return <div ref={ref}>Popover</div>;
}

async function openPalette(props: HarnessProps = {}) {
  const view = render(<Harness {...props} />);
  await userEvent.click(screen.getByRole("button", { name: "Open palette" }));
  return { ...view, update: (next: HarnessProps) => view.rerender(<Harness {...props} {...next} />) };
}

const field = () => screen.getByRole("combobox");
const selected = () => screen.getByRole("option", { selected: true });

describe("Palette", () => {
  describe("sections keyed by caption", () => {
    it("keeps the rows of an existing section when a captioned section arrives above it", async () => {
      const { update } = await openPalette({ sections: [{ caption: "Projects", rows: [openProject, renameProject] }] });
      const before = [screen.getByRole("option", { name: "Open project" }), screen.getByRole("option", { name: "Rename project" })];

      update({
        sections: [
          { caption: "Recent", rows: [exportReport] },
          { caption: "Projects", rows: [openProject, renameProject] },
        ],
      });

      expect(screen.getByRole("group", { name: "Recent" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Open project" })).toBe(before[0]);
      expect(screen.getByRole("option", { name: "Rename project" })).toBe(before[1]);
    });

    it("draws each of two sections that share a caption with its own rows, also after an update", async () => {
      const twice = (first: PaletteRow[], second: PaletteRow[]) => [
        { caption: "Recent", rows: first },
        { caption: "Recent", rows: second },
      ];
      const { update } = await openPalette({ sections: twice([openProject], [exportReport]) });

      update({ sections: twice([renameProject, openProject], [archiveProject]) });

      const groups = screen.getAllByRole("group", { name: "Recent" });
      expect(groups.map((group) => within(group).getAllByRole("option").map((option) => option.textContent))).toEqual([
        ["Rename project", "Open project"],
        ["Archive project"],
      ]);
    });
  });

  describe("rendering", () => {
    it("renders the sections with their captions", async () => {
      await openPalette({
        sections: [
          { caption: "Projects", rows: [openProject] },
          { caption: "Reports", rows: [exportReport] },
        ],
      });

      expect(within(screen.getByRole("group", { name: "Projects" })).getByRole("option", { name: "Open project" })).toBeInTheDocument();
      expect(within(screen.getByRole("group", { name: "Reports" })).getByRole("option", { name: "Export report" })).toBeInTheDocument();
    });

    it("leaves out a section without rows", async () => {
      await openPalette({
        sections: [
          { caption: "Recent", rows: [] },
          { caption: "Projects", rows: [openProject] },
        ],
      });

      expect(screen.queryByText("Recent")).not.toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Recent" })).not.toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Projects" })).toBeInTheDocument();
    });

    it("shows the empty text when no row is left", async () => {
      await openPalette({ initialQuery: "zzz", sections: [{ caption: "Projects", rows: [] }] });

      expect(screen.getByText("No results")).toBeInTheDocument();
      expect(screen.queryByRole("option")).not.toBeInTheDocument();
    });

    it("does not show the empty text for a blank field", async () => {
      await openPalette({ sections: [] });

      expect(screen.queryByText("No results")).not.toBeInTheDocument();
    });

    it("does not show the empty text for a field of spaces", async () => {
      await openPalette({ initialQuery: "   ", sections: [] });

      expect(screen.queryByText("No results")).not.toBeInTheDocument();
    });

    it("shows the empty text for a blank field with emptyOnBlank", async () => {
      await openPalette({ sections: [], emptyOnBlank: true });

      expect(screen.getByText("No results")).toBeInTheDocument();
    });

    it("does not show the empty text while the rows load", async () => {
      await openPalette({ initialQuery: "zzz", sections: [], loading: true });

      expect(screen.queryByText("No results")).not.toBeInTheDocument();
    });

    it("has no footer without the prop", async () => {
      await openPalette();

      expect(within(screen.getByRole("dialog")).queryByRole("button")).not.toBeInTheDocument();
    });

    it("shows a footer node below the rows", async () => {
      await openPalette({ footer: <button type="button">Pin search</button> });

      expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Pin search" })).toBeInTheDocument();
    });

    it("hands the highlighted row to a footer function and follows the highlight", async () => {
      await openPalette({ footer: (active) => <p>Hint for {active?.title ?? "nothing"}</p> });
      expect(screen.getByText("Hint for Open project")).toBeInTheDocument();

      await userEvent.keyboard("{ArrowDown}");

      expect(screen.getByText("Hint for Rename project")).toBeInTheDocument();
      expect(screen.queryByText("Hint for Open project")).not.toBeInTheDocument();
    });

    it("hands null to a footer function when no row is shown", async () => {
      await openPalette({ sections: [], footer: (active) => <p>Hint for {active?.title ?? "nothing"}</p> });

      expect(screen.getByText("Hint for nothing")).toBeInTheDocument();
    });

    it("has no aside without the prop", async () => {
      await openPalette();

      expect(screen.getByRole("combobox").closest("label")?.textContent).toBe("");
    });

    it("shows an aside node in the row of the field", async () => {
      await openPalette({ aside: "4 projects" });

      expect(screen.getByRole("combobox").closest("label")).toHaveTextContent("4 projects");
      expect(within(screen.getByRole("listbox")).queryByText("4 projects")).not.toBeInTheDocument();
    });

    it("hands the highlighted row to an aside function and follows the highlight", async () => {
      await openPalette({ aside: (active) => `On ${active?.title ?? "nothing"}` });
      expect(screen.getByText("On Open project")).toBeInTheDocument();

      await userEvent.keyboard("{ArrowDown}");

      expect(screen.getByText("On Rename project")).toBeInTheDocument();
      expect(screen.queryByText("On Open project")).not.toBeInTheDocument();
    });

    it("hands null to an aside function when no row is shown", async () => {
      await openPalette({ sections: [], aside: (active) => `On ${active?.title ?? "nothing"}` });

      expect(screen.getByText("On nothing")).toBeInTheDocument();
    });

    it("shows an overlay node inside the dialog", async () => {
      await openPalette({ overlay: <aside>Preview card</aside> });

      expect(within(screen.getByRole("dialog")).getByText("Preview card")).toBeInTheDocument();
    });

    it("shows no overlay without the prop", async () => {
      await openPalette();

      expect(within(screen.getByRole("dialog")).queryByRole("complementary")).not.toBeInTheDocument();
    });

    it("hands the highlighted row to an overlay function and follows the highlight", async () => {
      await openPalette({ overlay: (active) => <aside>peek:{active?.title ?? "nothing"}</aside> });
      expect(within(screen.getByRole("dialog")).getByText("peek:Open project")).toBeInTheDocument();

      await userEvent.keyboard("{ArrowDown}");

      expect(within(screen.getByRole("dialog")).getByText("peek:Rename project")).toBeInTheDocument();
      expect(screen.queryByText("peek:Open project")).not.toBeInTheDocument();
    });

    it("hands null to an overlay function when no row is shown", async () => {
      await openPalette({ sections: [], overlay: (active) => <aside>peek:{active?.title ?? "nothing"}</aside> });

      expect(screen.getByText("peek:nothing")).toBeInTheDocument();
    });

    it("gives an object ref the listbox, whose selected child is the highlighted row", async () => {
      const listRef = { current: null as HTMLDivElement | null };
      await openPalette({ listRef });

      expect(listRef.current).toBe(screen.getByRole("listbox"));
      expect(listRef.current?.querySelector('[aria-selected="true"]')).toBe(selected());

      await userEvent.keyboard("{ArrowDown}");

      expect(listRef.current?.querySelector('[aria-selected="true"]')).toBe(selected());
      expect(selected()).toHaveAccessibleName("Rename project");
    });

    it("gives a callback ref the listbox", async () => {
      let element: HTMLDivElement | null = null;
      await openPalette({
        listRef: (next) => {
          element = next;
        },
      });

      expect(element).toBe(screen.getByRole("listbox"));
      expect((element as HTMLDivElement | null)?.querySelector('[aria-selected="true"]')).toBe(selected());
    });

    it("is in English by default", async () => {
      await openPalette();

      expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
      expect(screen.getByRole("listbox", { name: "Command palette" })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Search" })).toHaveAttribute("placeholder", "Search");
    });

    it("shows the texts it is given", async () => {
      const { update } = await openPalette({ initialQuery: "zzz", texts: { label: "Jump to", placeholder: "Find a page", empty: "Nothing here" } });

      expect(screen.getByRole("dialog", { name: "Jump to" })).toBeInTheDocument();
      expect(screen.getByRole("listbox", { name: "Jump to" })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Find a page" })).toHaveAttribute("placeholder", "Find a page");

      update({ sections: [], texts: { label: "Jump to", placeholder: "Find a page", empty: "Nothing here" } });

      expect(screen.getByText("Nothing here")).toBeInTheDocument();
    });

    it("writes a shortcut as one key cap per modifier and one for the key", async () => {
      await openPalette({ sections: plain(row("sidebar", "Toggle sidebar", { keys: "⇧⌘K" })) });
      const option = screen.getByRole("option");

      expect(within(option).getByText("⇧")).toBeInTheDocument();
      expect(within(option).getByText("⌘")).toBeInTheDocument();
      expect(within(option).getByText("K")).toBeInTheDocument();
      expect(within(option).queryByText("⇧⌘K")).not.toBeInTheDocument();
    });

    it("writes a named key as a single key cap after the modifier", async () => {
      await openPalette({ sections: plain(row("spotlight", "Show launcher", { keys: "⌘Space" })) });
      const option = screen.getByRole("option");

      expect(within(option).getByText("⌘")).toBeInTheDocument();
      expect(within(option).getByText("Space")).toBeInTheDocument();
      expect(within(option).queryByText("⌘Space")).not.toBeInTheDocument();
    });

    it("exposes whether a row is checked", async () => {
      await openPalette({
        sections: plain(row("dark", "Dark mode", { checked: true }), row("compact", "Compact list", { checked: false }), row("zoom", "Zoom in")),
      });

      expect(screen.getByRole("option", { name: "Dark mode" })).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("option", { name: "Compact list" })).toHaveAttribute("aria-checked", "false");
      expect(screen.getByRole("option", { name: "Zoom in" })).not.toHaveAttribute("aria-checked");
    });

    it("shows the detail of a row beside its title", async () => {
      await openPalette({ sections: plain(row("export", "Export report", { detail: "File menu" })) });

      expect(within(screen.getByRole("option")).getByText("File menu")).toBeInTheDocument();
    });
  });

  describe("semantics", () => {
    it("is a modal dialog named by its label", async () => {
      await openPalette();

      expect(screen.getByRole("dialog", { name: "Command palette" })).toHaveAttribute("aria-modal", "true");
    });

    it("ties the field to the list and to the highlighted row", async () => {
      await openPalette();
      const input = field();

      expect(input).toHaveAttribute("aria-expanded", "true");
      expect(input).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
      expect(input).toHaveAttribute("aria-activedescendant", selected().id);

      await userEvent.keyboard("{ArrowDown}");

      expect(input).toHaveAttribute("aria-activedescendant", selected().id);
      expect(selected()).toHaveAccessibleName("Rename project");
    });

    it("marks exactly one row as selected", async () => {
      await openPalette();

      expect(screen.getAllByRole("option", { selected: true })).toHaveLength(1);
      expect(screen.getAllByRole("option", { selected: false })).toHaveLength(3);
    });

    it("marks a disabled row as disabled", async () => {
      await openPalette({ sections: plain(row("a", "Open project"), row("b", "Archive project", { disabled: true })) });

      expect(screen.getByRole("option", { name: "Archive project" })).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByRole("option", { name: "Open project" })).not.toHaveAttribute("aria-disabled");
    });

    it("marks the list busy while the rows load", async () => {
      const { update } = await openPalette({ loading: true });
      expect(screen.getByRole("listbox")).toHaveAttribute("aria-busy", "true");

      update({ loading: false });

      expect(screen.getByRole("listbox")).toHaveAttribute("aria-busy", "false");
    });
  });

  describe("highlight", () => {
    it("starts on the first row", async () => {
      await openPalette();

      expect(selected()).toHaveAccessibleName("Open project");
    });

    it("starts on the first enabled row when the first is disabled", async () => {
      await openPalette({ sections: plain(row("a", "Archive project", { disabled: true }), row("b", "Open project"), row("c", "Rename project")) });

      expect(selected()).toHaveAccessibleName("Open project");
    });

    it("moves down to the next enabled row and skips a disabled one", async () => {
      await openPalette({ sections: plain(row("a", "Open project"), row("b", "Archive project", { disabled: true }), row("c", "Rename project")) });

      await userEvent.keyboard("{ArrowDown}");

      expect(selected()).toHaveAccessibleName("Rename project");
    });

    it("moves up to the previous row", async () => {
      await openPalette();
      await userEvent.keyboard("{ArrowDown}{ArrowDown}");

      await userEvent.keyboard("{ArrowUp}");

      expect(selected()).toHaveAccessibleName("Rename project");
    });

    it("wraps from the last row to the first on down", async () => {
      await openPalette({ sections: plain(row("a", "Open project"), row("b", "Rename project")) });

      await userEvent.keyboard("{ArrowDown}{ArrowDown}");

      expect(selected()).toHaveAccessibleName("Open project");
    });

    it("wraps from the first row to the last enabled row on up", async () => {
      await openPalette({ sections: plain(row("a", "Open project"), row("b", "Rename project"), row("c", "Archive project", { disabled: true })) });

      await userEvent.keyboard("{ArrowUp}");

      expect(selected()).toHaveAccessibleName("Rename project");
    });

    it("moves across sections as one list", async () => {
      await openPalette({
        sections: [
          { caption: "Projects", rows: [openProject] },
          { caption: "Reports", rows: [exportReport] },
        ],
      });

      await userEvent.keyboard("{ArrowDown}");

      expect(selected()).toHaveAccessibleName("Export report");
    });

    it("does nothing on the arrows or Return when there are no rows", async () => {
      const onRun = vi.fn();
      await openPalette({ sections: [], onRun });

      await userEvent.keyboard("{ArrowDown}{ArrowUp}{Enter}");

      expect(onRun).not.toHaveBeenCalled();
      expect(field()).not.toHaveAttribute("aria-activedescendant");
    });

    it("selects an enabled row when the pointer moves over it", async () => {
      await openPalette();

      await userEvent.hover(screen.getByRole("option", { name: "Archive project" }));

      expect(selected()).toHaveAccessibleName("Archive project");
    });

    it("keeps the highlight when the pointer moves over a disabled row", async () => {
      await openPalette({ sections: plain(row("a", "Open project"), row("b", "Archive project", { disabled: true })) });

      await userEvent.hover(screen.getByRole("option", { name: "Archive project" }));

      expect(selected()).toHaveAccessibleName("Open project");
    });

    it("starts over on the first enabled row when new rows come in", async () => {
      const { update } = await openPalette();
      await userEvent.keyboard("{ArrowDown}");
      expect(selected()).toHaveAccessibleName("Rename project");

      update({ sections: plain(row("n1", "Duplicate project", { disabled: true }), row("n2", "Share project"), row("n3", "Delete project")) });

      expect(selected()).toHaveAccessibleName("Share project");
    });

    it("keeps the highlight when the same rows come in again with another state", async () => {
      const { update } = await openPalette({ sections: plain(row("dark", "Dark mode", { checked: false }), row("zoom", "Zoom in")) });
      await userEvent.keyboard("{ArrowDown}");
      expect(selected()).toHaveAccessibleName("Zoom in");

      update({ sections: plain(row("dark", "Dark mode", { checked: true }), row("zoom", "Zoom in")) });

      expect(selected()).toHaveAccessibleName("Zoom in");
      expect(screen.getByRole("option", { name: "Dark mode" })).toHaveAttribute("aria-checked", "true");
    });
  });

  describe("scrolling the highlighted row into view", () => {
    let scrolled: Element[];
    const original = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");

    beforeEach(() => {
      scrolled = [];
      Object.defineProperty(Element.prototype, "scrollIntoView", {
        configurable: true,
        writable: true,
        value(this: Element) {
          scrolled.push(this);
        },
      });
    });

    afterEach(() => {
      if (original) Object.defineProperty(Element.prototype, "scrollIntoView", original);
      else delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    const leadingDisabled = (...titles: string[]) =>
      plain(row("lead", "Pinned project", { disabled: true }), ...titles.map((title) => row(title, title)));

    it("does not scroll a row the pointer highlighted", async () => {
      await openPalette({ sections: leadingDisabled("Open project", "Rename project", "Archive project") });
      scrolled.length = 0;

      await userEvent.hover(screen.getByRole("option", { name: "Archive project" }));

      expect(selected()).toHaveAccessibleName("Archive project");
      expect(scrolled).not.toContain(selected());
    });

    it("scrolls the row a key move highlighted", async () => {
      await openPalette({ sections: leadingDisabled("Open project", "Rename project", "Archive project") });
      scrolled.length = 0;

      await userEvent.keyboard("{ArrowDown}");

      expect(selected()).toHaveAccessibleName("Rename project");
      expect(scrolled).toContain(selected());
    });

    it("scrolls the highlighted row when new rows come in, even if the pointer had highlighted it", async () => {
      const { update } = await openPalette({ sections: leadingDisabled("Open project", "Rename project") });
      await userEvent.hover(screen.getByRole("option", { name: "Open project" }));
      scrolled.length = 0;

      update({ sections: plain(row("lead2", "Pinned report", { disabled: true }), row("Open project", "Open project"), row("Export report", "Export report")) });

      expect(selected()).toHaveAccessibleName("Open project");
      expect(scrolled).toContain(selected());
    });
  });

  describe("onHighlight", () => {
    it("hands over the first row when the palette opens", async () => {
      const onHighlight = vi.fn();

      await openPalette({ onHighlight });

      expect(onHighlight).toHaveBeenLastCalledWith(openProject);
    });

    it("hands over null when the palette opens without rows", async () => {
      const onHighlight = vi.fn();

      await openPalette({ sections: [], onHighlight });

      expect(onHighlight).toHaveBeenLastCalledWith(null);
    });

    it("hands over the row an arrow key moves to", async () => {
      const onHighlight = vi.fn();
      await openPalette({ onHighlight });

      await userEvent.keyboard("{ArrowDown}");
      expect(onHighlight).toHaveBeenLastCalledWith(renameProject);

      await userEvent.keyboard("{ArrowUp}");
      expect(onHighlight).toHaveBeenLastCalledWith(openProject);
    });

    it("hands over the row the pointer moves onto", async () => {
      const onHighlight = vi.fn();
      await openPalette({ onHighlight });

      await userEvent.hover(screen.getByRole("option", { name: "Archive project" }));

      expect(onHighlight).toHaveBeenLastCalledWith(archiveProject);
    });

    it("hands over the first enabled row of new rows", async () => {
      const onHighlight = vi.fn();
      const { update } = await openPalette({ onHighlight });
      const shareProject = row("n2", "Share project");

      update({ sections: plain(row("n1", "Duplicate project", { disabled: true }), shareProject) });

      expect(onHighlight).toHaveBeenLastCalledWith(shareProject);
    });

    it("hands over null when the rows run out", async () => {
      const onHighlight = vi.fn();
      const { update } = await openPalette({ onHighlight });

      update({ sections: [] });

      expect(onHighlight).toHaveBeenLastCalledWith(null);
    });

    it("tells of each highlight once, not again when it renders again with the same one", async () => {
      const seen: Array<string | null> = [];
      const { update } = await openPalette({ onHighlight: (highlighted) => seen.push(highlighted?.id ?? null) });
      await userEvent.keyboard("{ArrowDown}");

      update({ footer: "Same rows" });
      await userEvent.hover(screen.getByRole("option", { name: "Rename project" }));

      expect(seen).toEqual(["open", "rename"]);
    });

    it("tells again when the same row is highlighted after another", async () => {
      const seen: Array<string | null> = [];
      await openPalette({ onHighlight: (highlighted) => seen.push(highlighted?.id ?? null) });

      await userEvent.keyboard("{ArrowDown}{ArrowUp}");

      expect(seen).toEqual(["open", "rename", "open"]);
    });
  });

  describe("running", () => {
    it("runs the highlighted row on Return", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun });
      await userEvent.keyboard("{ArrowDown}");

      await userEvent.keyboard("{Enter}");

      expect(onRun).toHaveBeenCalledWith(renameProject, expect.anything());
    });

    it("runs a row that is clicked", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun });

      await userEvent.click(screen.getByRole("option", { name: "Export report" }));

      expect(onRun).toHaveBeenCalledWith(exportReport, expect.anything());
    });

    it("hands the click to onRun, with its modifiers", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun });

      fireEvent.click(screen.getByRole("option", { name: "Export report" }), { metaKey: true });

      expect(onRun).toHaveBeenLastCalledWith(exportReport, expect.objectContaining({ type: "click", metaKey: true }));
    });

    it("hands the Return to onRun", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun });

      await userEvent.keyboard("{Enter}");

      expect(onRun).toHaveBeenLastCalledWith(openProject, expect.objectContaining({ type: "keydown", key: "Enter" }));
    });

    it("does not run a disabled row that is clicked", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun, sections: plain(row("a", "Open project"), row("b", "Archive project", { disabled: true })) });

      await userEvent.click(screen.getByRole("option", { name: "Archive project" }));

      expect(onRun).not.toHaveBeenCalled();
    });

    it("leaves closing to the app", async () => {
      const onClose = vi.fn();
      await openPalette({ onClose });

      await userEvent.keyboard("{Enter}");
      await userEvent.click(screen.getByRole("option", { name: "Export report" }));

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it.each([
      ["Command", "{Meta>}{Enter}{/Meta}"],
      ["Option", "{Alt>}{Enter}{/Alt}"],
      ["Shift", "{Shift>}{Enter}{/Shift}"],
      ["Control", "{Control>}{Enter}{/Control}"],
    ])("does not run on Return with %s held", async (_name, keys) => {
      const onRun = vi.fn();
      await openPalette({ onRun });

      await userEvent.keyboard(keys);

      expect(onRun).not.toHaveBeenCalled();
    });

    it("does not run on the Return that ends an input method composition", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun });

      fireEvent.keyDown(field(), { key: "Enter", isComposing: true });

      expect(onRun).not.toHaveBeenCalled();
    });

    it("does not run on a Return reported with key code 229", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun });

      fireEvent.keyDown(field(), { key: "Enter", keyCode: 229 });

      expect(onRun).not.toHaveBeenCalled();
    });
  });

  describe("the app's keys", () => {
    it("hands the event and the highlighted row to onKeyDown", async () => {
      const onKeyDown = vi.fn();
      await openPalette({ onKeyDown });
      await userEvent.keyboard("{ArrowDown}");

      await userEvent.keyboard("{Meta>}c{/Meta}");

      expect(onKeyDown).toHaveBeenLastCalledWith(expect.objectContaining({ key: "c", metaKey: true }), renameProject);
    });

    it("hands null as the row when none is shown", async () => {
      const onKeyDown = vi.fn();
      await openPalette({ onKeyDown, sections: [] });

      await userEvent.keyboard("{Meta>}c{/Meta}");

      expect(onKeyDown).toHaveBeenLastCalledWith(expect.objectContaining({ key: "c" }), null);
    });

    it("does not run on Return that the app handled", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun, onKeyDown: (event) => event.key === "Enter" && event.preventDefault() });

      await userEvent.keyboard("{Enter}");

      expect(onRun).not.toHaveBeenCalled();
    });

    it("does not move on an arrow that the app handled", async () => {
      await openPalette({ onKeyDown: (event) => event.key === "ArrowDown" && event.preventDefault() });

      await userEvent.keyboard("{ArrowDown}");

      expect(selected()).toHaveAccessibleName("Open project");
    });

    it("still moves on an arrow the app left alone", async () => {
      await openPalette({ onKeyDown: (event) => event.key === "Enter" && event.preventDefault() });

      await userEvent.keyboard("{ArrowDown}");

      expect(selected()).toHaveAccessibleName("Rename project");
    });
  });

  describe("Return while the rows load", () => {
    const fresh = plain(row("n1", "Share project", { disabled: true }), row("n2", "Duplicate project"), row("n3", "Delete project"));

    it("does not run at once", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun, loading: true });

      await userEvent.keyboard("{Enter}");

      expect(onRun).not.toHaveBeenCalled();
    });

    it("runs the first enabled row of the new rows once they are there", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, loading: true });
      await userEvent.keyboard("{Enter}");

      update({ loading: false, sections: fresh });

      expect(onRun).toHaveBeenCalledTimes(1);
      expect(onRun).toHaveBeenCalledWith(fresh[0].rows[1], expect.anything());
    });

    it("hands the kept Return to onRun", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, loading: true });
      await userEvent.keyboard("{Enter}");

      update({ loading: false, sections: fresh });

      expect(onRun).toHaveBeenCalledWith(fresh[0].rows[1], expect.objectContaining({ key: "Enter" }));
    });

    it("runs once for two Returns", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, loading: true });
      await userEvent.keyboard("{Enter}{Enter}");

      update({ loading: false, sections: fresh });

      expect(onRun).toHaveBeenCalledTimes(1);
    });

    it("runs once, not again on later renders", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, loading: true });
      await userEvent.keyboard("{Enter}");
      update({ loading: false, sections: fresh });

      update({ loading: false, sections: plain(row("n9", "Archive project")) });

      expect(onRun).toHaveBeenCalledTimes(1);
    });

    it("runs nothing when the query was typed in the meantime", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, loading: true });
      await userEvent.keyboard("{Enter}");
      await userEvent.type(field(), "x");

      update({ loading: false, sections: fresh });

      expect(onRun).not.toHaveBeenCalled();
    });

    it("runs nothing when the app set the query in the meantime", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, loading: true });
      await userEvent.keyboard("{Enter}");
      await userEvent.click(screen.getByRole("button", { name: "Preset query" }));

      update({ loading: false, sections: fresh });

      expect(onRun).not.toHaveBeenCalled();
    });

    it("runs nothing when the loading ends with no rows, nor when rows come later", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, loading: true });
      await userEvent.keyboard("{Enter}");

      update({ loading: false, sections: [] });
      update({ loading: false, sections: fresh });

      expect(onRun).not.toHaveBeenCalled();
    });

    it("runs nothing when the palette closed before the rows came", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, loading: true });
      await userEvent.keyboard("{Enter}");
      await userEvent.keyboard("{Escape}");
      update({ loading: false, sections: fresh });

      await userEvent.click(screen.getByRole("button", { name: "Open palette" }));

      expect(onRun).not.toHaveBeenCalled();
    });
  });

  describe("runsModifiedReturn", () => {
    const fresh = plain(row("n1", "Duplicate project"), row("n2", "Delete project"));

    it("runs the highlighted row on ⌘Return, handing over the event", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun, runsModifiedReturn: true });
      await userEvent.keyboard("{ArrowDown}");

      await userEvent.keyboard("{Meta>}{Enter}{/Meta}");

      expect(onRun).toHaveBeenCalledWith(renameProject, expect.objectContaining({ key: "Enter", metaKey: true }));
    });

    it("still runs the highlighted row on plain Return", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun, runsModifiedReturn: true });

      await userEvent.keyboard("{Enter}");

      expect(onRun).toHaveBeenCalledWith(openProject, expect.objectContaining({ metaKey: false }));
    });

    it("keeps a ⌘Return while the rows load and runs the new highlighted row once they are there", async () => {
      const onRun = vi.fn();
      const { update } = await openPalette({ onRun, runsModifiedReturn: true, loading: true });

      await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
      expect(onRun).not.toHaveBeenCalled();
      update({ loading: false, sections: fresh });

      expect(onRun).toHaveBeenCalledTimes(1);
      expect(onRun).toHaveBeenCalledWith(fresh[0].rows[0], expect.objectContaining({ metaKey: true }));
    });

    it("leaves ⌘Return to the app's onKeyDown without it", async () => {
      const onRun = vi.fn();
      const onKeyDown = vi.fn();
      await openPalette({ onRun, onKeyDown });

      await userEvent.keyboard("{Meta>}{Enter}{/Meta}");

      expect(onRun).not.toHaveBeenCalled();
      expect(onKeyDown).toHaveBeenLastCalledWith(expect.objectContaining({ key: "Enter", metaKey: true }), openProject);
    });
  });

  describe("closing", () => {
    it("closes once on Escape", async () => {
      const onClose = vi.fn();
      await openPalette({ onClose });

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("keeps the Escape from a listener on the window", async () => {
      const windowListener = vi.fn();
      window.addEventListener("keydown", windowListener);
      try {
        await openPalette();

        await userEvent.keyboard("{Escape}");

        expect(windowListener).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener("keydown", windowListener);
      }
    });

    it("does not close on Escape while an input method composes", async () => {
      const onClose = vi.fn();
      await openPalette({ onClose });

      fireEvent.keyDown(field(), { key: "Escape", isComposing: true });

      expect(onClose).not.toHaveBeenCalled();
    });

    it("stays open on Escape while a popover is above it", async () => {
      const onClose = vi.fn();
      await openPalette({ onClose, later: () => <Popover /> });
      await userEvent.click(screen.getByRole("button", { name: "Show more" }));

      await userEvent.keyboard("{Escape}");

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
    });

    it("stays open on Escape while a sheet opened later is above it, then closes on the next", async () => {
      const onClose = vi.fn();
      await openPalette({
        onClose,
        later: (close) => (
          <Modal label="Confirm" onClose={close}>
            <button type="button">Keep</button>
          </Modal>
        ),
      });
      await userEvent.click(screen.getByRole("button", { name: "Show more" }));
      expect(screen.getByRole("dialog", { name: "Confirm" })).toBeInTheDocument();

      await userEvent.keyboard("{Escape}");

      expect(screen.queryByRole("dialog", { name: "Confirm" })).not.toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("closes when the scrim is pressed", async () => {
      const onClose = vi.fn();
      await openPalette({ onClose });

      await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("dialog").parentElement! });

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("stays open when the panel is pressed", async () => {
      const onClose = vi.fn();
      await openPalette({ onClose });

      await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("dialog") });
      await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("option", { name: "Open project" }) });

      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe("focus", () => {
    it("puts the focus in the field when it opens", async () => {
      await openPalette();

      expect(field()).toHaveFocus();
    });

    it("keeps the focus in the field on Tab and Shift+Tab", async () => {
      await openPalette({ footer: <button type="button">Pin search</button> });

      await userEvent.tab();
      expect(field()).toHaveFocus();
      await userEvent.tab({ shift: true });

      expect(field()).toHaveFocus();
    });

    it("keeps the focus in the field when a row is pressed", async () => {
      await openPalette();

      await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("option", { name: "Rename project" }) });

      expect(field()).toHaveFocus();
    });

    it("keeps the focus in the field when a footer button is pressed", async () => {
      await openPalette({ footer: <button type="button">Pin search</button> });

      await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("button", { name: "Pin search" }) });

      expect(field()).toHaveFocus();
    });

    it("returns the focus to the button that opened it", async () => {
      await openPalette();

      await userEvent.keyboard("{Escape}");

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open palette" })).toHaveFocus();
    });

    it("keeps the focus where a run moved it on purpose", async () => {
      const onRun = vi.fn(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
      await openPalette({ onRun, closeOnRun: true });

      await userEvent.keyboard("{Enter}");

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
    });
  });

  describe("typing", () => {
    it("hands the typed text to onQueryChange", async () => {
      const onQueryChange = vi.fn();
      await openPalette({ onQueryChange });

      await userEvent.keyboard("dep");

      expect(onQueryChange).toHaveBeenLastCalledWith("dep");
    });

    it("shows the query it is given", async () => {
      await openPalette({ initialQuery: "deploy" });

      expect(field()).toHaveValue("deploy");
    });

    it("shows a query the app sets", async () => {
      await openPalette();

      await userEvent.click(screen.getByRole("button", { name: "Preset query" }));

      expect(field()).toHaveValue("preset");
    });
  });

  describe("row extras", () => {
    it("shows the note with the title", async () => {
      await openPalette({ sections: plain(row("inbox", "Inbox", { note: "3 unread" })) });

      const note = screen.getByText("3 unread");
      expect(note.parentElement).toHaveTextContent(/^Inbox/);
      expect(screen.getByRole("option")).toHaveTextContent("Inbox3 unread");
    });

    it("shows the meta before the keys", async () => {
      await openPalette({ sections: plain(row("sidebar", "Toggle sidebar", { meta: "Today", keys: "⇧⌘K" })) });

      const meta = screen.getByText("Today");
      const key = within(screen.getByRole("option")).getByText("K");
      expect(meta.compareDocumentPosition(key) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows the meta of a row without keys", async () => {
      await openPalette({ sections: plain(row("budget", "Budget", { meta: <em>Updated May 3</em> })) });

      expect(within(screen.getByRole("option")).getByText("Updated May 3")).toBeInTheDocument();
    });

    it("draws the content in place of the title and still names the row by it", async () => {
      await openPalette({ sections: plain(row("plan", "Quarterly plan", { content: <em>Match in the notes</em>, detail: "Hidden detail" })) });

      const option = screen.getByRole("option", { name: "Quarterly plan" });
      expect(within(option).getByText("Match in the notes")).toBeInTheDocument();
      expect(within(option).queryByText("Quarterly plan")).not.toBeInTheDocument();
      expect(within(option).queryByText("Hidden detail")).not.toBeInTheDocument();
    });

    it("puts the attributes on the option", async () => {
      await openPalette({ sections: plain(row("plan", "Quarterly plan", { attributes: { "data-kind": "page", "data-path": "plans/q3" } })) });

      expect(screen.getByRole("option", { name: "Quarterly plan" })).toHaveAttribute("data-kind", "page");
      expect(screen.getByRole("option", { name: "Quarterly plan" })).toHaveAttribute("data-path", "plans/q3");
    });

    it.each([
      [true, "visible", "true"],
      [false, "hidden", "false"],
    ])("shows the icon and the check of a row that is checked: %s", async (checked, visibility, ariaChecked) => {
      await openPalette({ sections: plain(row("dark", "Dark mode", { checked, icon: <span>Moon icon</span> })) });

      const option = screen.getByRole("option", { name: /Dark mode/ });
      expect(within(option).getByText("Moon icon")).toBeInTheDocument();
      expect(option.querySelector(".palette__check")).toHaveAttribute("visibility", visibility);
      expect(option).toHaveAttribute("aria-checked", ariaChecked);
    });

    it("keeps a check slot on every row of a list with options", async () => {
      await openPalette({ sections: plain(row("dark", "Dark mode", { checked: true }), row("zoom", "Zoom in")) });

      for (const option of screen.getAllByRole("option")) expect(option.querySelector(".palette__check")).not.toBeNull();
      expect(screen.getByRole("option", { name: "Zoom in" })).not.toHaveAttribute("aria-checked");
    });
  });

  describe("attributes", () => {
    it("puts the data attributes it is given on the panel of the sheet", async () => {
      await openPalette({ attributes: { "data-window": "quick-find" } });

      expect(screen.getByRole("dialog", { name: "Command palette" })).toHaveAttribute("data-window", "quick-find");
    });
  });

  describe("variant panel", () => {
    function PanelHost({ open = true, ...rest }: { open?: boolean } & Partial<PaletteProps>) {
      return (
        <>
          <button type="button">Outside</button>
          {open && <Palette query="" sections={SECTIONS} onQueryChange={() => {}} onRun={() => {}} onClose={() => {}} variant="panel" {...rest} />}
        </>
      );
    }

    it("renders in place, with no scrim", () => {
      const { container } = render(<PanelHost />);

      const dialog = screen.getByRole("dialog", { name: "Command palette" });
      expect(container).toContainElement(dialog);
      expect(dialog.parentElement).toBe(container);
    });

    it("lies in a portal on a scrim as a sheet", async () => {
      const { container } = await openPalette();

      expect(container).not.toContainElement(screen.getByRole("dialog"));
    });

    it("registers no overlay, so the page's shortcuts stay on", () => {
      render(<PanelHost />);

      expect(openOverlays()).toHaveLength(0);
      expect(overlayTakesKeys()).toBe(false);
    });

    it("puts the data attributes it is given on the panel", () => {
      render(<PanelHost attributes={{ "data-window": "quick-find" }} />);

      expect(screen.getByRole("dialog")).toHaveAttribute("data-window", "quick-find");
    });

    it("is not modal", () => {
      render(<PanelHost />);

      expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-modal");
    });

    it("takes the focus into the field and shows its rows", () => {
      render(<PanelHost />);

      expect(field()).toHaveFocus();
      expect(screen.getAllByRole("option")).toHaveLength(4);
    });

    it("takes the focus back to the field when its window gets the keys again", () => {
      render(<PanelHost />);
      screen.getByRole("button", { name: "Outside" }).focus();

      act(() => {
        window.dispatchEvent(new Event("focus"));
      });

      expect(field()).toHaveFocus();
    });

    it("stops taking the focus back once unmounted", () => {
      const { rerender } = render(<PanelHost />);
      rerender(<PanelHost open={false} />);
      const outside = screen.getByRole("button", { name: "Outside" });
      outside.focus();

      act(() => {
        window.dispatchEvent(new Event("focus"));
      });

      expect(outside).toHaveFocus();
    });

    it("does not return the focus to what had it before when it unmounts", () => {
      const { rerender } = render(<PanelHost open={false} />);
      const outside = screen.getByRole("button", { name: "Outside" });
      outside.focus();
      rerender(<PanelHost />);
      expect(field()).toHaveFocus();

      rerender(<PanelHost open={false} />);

      expect(outside).not.toHaveFocus();
    });

    it("calls onClose on Escape", async () => {
      const onClose = vi.fn();
      render(<PanelHost onClose={onClose} />);

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("still moves the highlight and runs a row", async () => {
      const onRun = vi.fn();
      render(<PanelHost onRun={onRun} />);

      await userEvent.keyboard("{ArrowDown}{Enter}");

      expect(onRun).toHaveBeenCalledWith(renameProject, expect.anything());
    });

    it("shows the empty text for a query that leaves no row", () => {
      render(<PanelHost query="zzz" sections={[]} />);

      expect(screen.getByText("No results")).toBeInTheDocument();
    });
  });

  describe("overlay registry", () => {
    it("registers a sheet while open and drops it when it unmounts", async () => {
      await openPalette();

      expect(openOverlays().map((overlay) => overlay.kind)).toEqual(["sheet"]);
      expect(openOverlays()[0].element).toBe(screen.getByRole("dialog"));
      expect(overlayTakesKeys()).toBe(true);

      await userEvent.keyboard("{Escape}");

      expect(openOverlays()).toHaveLength(0);
      expect(overlayTakesKeys()).toBe(false);
    });
  });
});
