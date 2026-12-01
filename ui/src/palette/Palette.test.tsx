import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
          onRun={(picked) => {
            onRun?.(picked);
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
      await openPalette({ sections: [{ caption: "Projects", rows: [] }] });

      expect(screen.getByText("No results")).toBeInTheDocument();
      expect(screen.queryByRole("option")).not.toBeInTheDocument();
    });

    it("does not show the empty text while the rows load", async () => {
      await openPalette({ sections: [], loading: true });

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

    it("is in English by default", async () => {
      await openPalette();

      expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
      expect(screen.getByRole("listbox", { name: "Command palette" })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Search" })).toHaveAttribute("placeholder", "Search");
    });

    it("shows the texts it is given", async () => {
      const { update } = await openPalette({ texts: { label: "Jump to", placeholder: "Find a page", empty: "Nothing here" } });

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

  describe("running", () => {
    it("runs the highlighted row on Return", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun });
      await userEvent.keyboard("{ArrowDown}");

      await userEvent.keyboard("{Enter}");

      expect(onRun).toHaveBeenCalledWith(renameProject);
    });

    it("runs a row that is clicked", async () => {
      const onRun = vi.fn();
      await openPalette({ onRun });

      await userEvent.click(screen.getByRole("option", { name: "Export report" }));

      expect(onRun).toHaveBeenCalledWith(exportReport);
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
      expect(onRun).toHaveBeenCalledWith(fresh[0].rows[1]);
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
