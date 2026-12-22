import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ConfirmHost,
  resetConfirm,
  resetOverlays,
  ShortcutsPage,
  type Chord,
  type ShortcutGroup,
  type ShortcutHolder,
  type ShortcutItem,
  type ShortcutsPageProps,
} from "../index";

const NEW_TASK: ShortcutItem = { id: "new-task", title: "New Task", description: "Works in every window", binding: "Mod+N", defaultBinding: "Mod+N" };
const ARCHIVE: ShortcutItem = { id: "archive", title: "Archive", description: "Moves the open task away", binding: "Mod+E", defaultBinding: "Mod+E" };
const PALETTE: ShortcutItem = { id: "palette", title: "Command Palette", binding: "Mod+K", defaultBinding: "Mod+K" };
const QUICK_FIND: ShortcutItem = { id: "quick-find", title: "Quick Find", binding: "Mod+J", defaultBinding: "Mod+K" };
const QUIT: ShortcutItem = { id: "quit", title: "Quit Notebook", description: "Closes every window", binding: "Mod+Q", defaultBinding: "Mod+Q", fixed: true };

const GROUPS: ShortcutGroup[] = [
  { id: "main", title: "In the main window", rows: [NEW_TASK, ARCHIVE, PALETTE, QUICK_FIND] },
  { id: "system", title: "System", description: "Keys the system keeps.", rows: [QUIT] },
];

const holdersIn =
  (groups: readonly ShortcutGroup[]) =>
  (item: ShortcutItem, binding: string): ShortcutHolder[] =>
    groups.flatMap((group) => group.rows).filter((other) => other.id !== item.id && other.binding === binding);

type HarnessProps = Partial<ShortcutsPageProps>;

function Harness({ groups = GROUPS, holders = holdersIn(groups), onChange = () => undefined, ...rest }: HarnessProps) {
  return (
    <>
      <ShortcutsPage groups={groups} holders={holders} onChange={onChange} {...rest} />
      <ConfirmHost />
    </>
  );
}

afterEach(() => {
  act(() => resetConfirm());
  resetOverlays();
});

const anchored = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-anchor="${id}"]`)!;
const recorder = (title: string) => screen.getByRole("button", { name: `Record shortcut for ${title}` });
const settle = () => act(async () => {});
const filter = () => screen.getByRole("searchbox", { name: "Search shortcuts" });

describe("ShortcutsPage", () => {
  describe("layout", () => {
    it("lists each group under its title with its rows", () => {
      render(<Harness />);

      const main = screen.getByRole("region", { name: "In the main window" });
      expect(within(main).getByText("New Task")).toBeInTheDocument();
      expect(within(main).getByText("Quick Find")).toBeInTheDocument();
      expect(within(screen.getByRole("region", { name: "System" })).getByText("Quit Notebook")).toBeInTheDocument();
      expect(screen.getByText("Keys the system keeps.")).toBeInTheDocument();
    });

    it("carries a group's anchor as data-anchor on its section", () => {
      const groups: ShortcutGroup[] = [
        { id: "main", title: "In the main window", anchor: "shortcuts-main", rows: [NEW_TASK] },
        { id: "system", title: "System", rows: [QUIT] },
      ];
      render(<Harness groups={groups} />);

      expect(screen.getByRole("region", { name: "In the main window" })).toHaveAttribute("data-anchor", "shortcuts-main");
      expect(screen.getByRole("region", { name: "System" })).not.toHaveAttribute("data-anchor");
    });

    it("shows the key of each row", () => {
      render(<Harness />);

      expect(recorder("New Task")).toHaveTextContent("⌘N");
      expect(recorder("Quick Find")).toHaveTextContent("⌘J");
    });

    it("anchors every row at its item id", () => {
      const { container } = render(<Harness />);

      for (const id of ["new-task", "archive", "palette", "quick-find", "quit"]) expect(anchored(container, id)).toBeInTheDocument();
      expect(within(anchored(container, "archive")).getByText("Archive")).toBeInTheDocument();
    });

    it("lists a fixed item with its key caps and no controls", () => {
      const { container } = render(<Harness />);

      const row = anchored(container, "quit");
      expect(within(row).getByText("Quit Notebook")).toBeInTheDocument();
      expect(within(row).getByRole("img", { name: "⌘Q" })).toBeInTheDocument();
      expect(within(row).queryAllByRole("button")).toEqual([]);
    });
  });

  describe("recording a key", () => {
    it("hands a free key to onChange with no commands to take it from", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}l{/Meta}");

      expect(onChange).toHaveBeenCalledWith({ action: "set", command: "quick-find", binding: "Mod+L", takenFrom: [] }, expect.objectContaining({ id: "quick-find" }));
    });

    it("asks first when another command holds the key, naming the holders", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const groups: ShortcutGroup[] = [{ id: "main", title: "Main", rows: [NEW_TASK, ARCHIVE, PALETTE, QUICK_FIND] }];
      render(<Harness groups={groups} holders={() => [{ id: "archive", title: "Archive" }, { id: "palette", title: "Command Palette" }]} onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}e{/Meta}");

      const dialog = screen.getByRole("alertdialog", { name: "⌘E is used by “Archive” and “Command Palette”" });
      expect(dialog).toHaveAccessibleDescription("Reassign it to “Quick Find”? “Archive” and “Command Palette” will have no shortcut.");
      expect(onChange).not.toHaveBeenCalled();
    });

    it("hands the key and the holder ids over once the question is confirmed", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}e{/Meta}");
      await user.click(screen.getByRole("button", { name: "Reassign" }));

      await waitFor(() => expect(onChange).toHaveBeenCalledWith({ action: "set", command: "quick-find", binding: "Mod+E", takenFrom: ["archive"] }, expect.objectContaining({ id: "quick-find" })));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("calls nothing when the question is cancelled", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}e{/Meta}");
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await settle();

      expect(onChange).not.toHaveBeenCalled();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("does nothing when the current key is recorded again", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} holders={() => [{ id: "archive", title: "Archive" }]} />);

      await user.click(recorder("New Task"));
      await user.keyboard("{Meta>}n{/Meta}");
      await settle();

      expect(onChange).not.toHaveBeenCalled();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("hands a recorded default key over as a reset", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const groups: ShortcutGroup[] = [{ id: "main", title: "Main", rows: [NEW_TASK, QUICK_FIND] }];
      render(<Harness groups={groups} onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}k{/Meta}");

      await waitFor(() => expect(onChange).toHaveBeenCalledWith({ action: "reset", command: "quick-find", takenFrom: [] }, expect.objectContaining({ id: "quick-find" })));
    });

    it("ignores a chord the item's accepts turns down", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const withModifier = (chord: Chord) => chord.mod;
      const groups: ShortcutGroup[] = [{ id: "global", title: "Global", rows: [{ ...QUICK_FIND, accepts: withModifier }] }];
      render(<Harness groups={groups} onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("l");
      await settle();

      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Press the new shortcut for Quick Find" })).toBeInTheDocument();
    });
  });

  describe("refuse", () => {
    const refuse = (_item: ShortcutItem, binding: string) => (binding === "Mod+W" ? "⌘W belongs to the window." : undefined);

    it("shows the reason on that row and makes no call", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const { container } = render(<Harness refuse={refuse} onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}w{/Meta}");
      await settle();

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("⌘W belongs to the window.");
      expect(anchored(container, "quick-find")).toContainElement(alert);
      expect(onChange).not.toHaveBeenCalled();
    });

    it("shows the reason a promise resolves to on that row and makes no call", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const { container } = render(
        <Harness refuse={async (_item, binding) => (binding === "Mod+W" ? "⌘W belongs to the window." : undefined)} onChange={onChange} />,
      );

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}w{/Meta}");

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("⌘W belongs to the window.");
      expect(anchored(container, "quick-find")).toContainElement(alert);
      expect(onChange).not.toHaveBeenCalled();
    });

    it("lets onChange run when a promise resolves to nothing", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness refuse={async () => undefined} onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}l{/Meta}");

      await waitFor(() => expect(onChange).toHaveBeenCalledWith({ action: "set", command: "quick-find", binding: "Mod+L", takenFrom: [] }, expect.objectContaining({ id: "quick-find" })));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("never asks about holders for a refused key", async () => {
      const user = userEvent.setup();
      render(<Harness refuse={refuse} holders={() => [{ id: "archive", title: "Archive" }]} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}w{/Meta}");
      await settle();

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("clears on the same row's next attempt", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness refuse={refuse} onChange={onChange} />);
      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}w{/Meta}");

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}l{/Meta}");

      await waitFor(() => expect(onChange).toHaveBeenCalledWith({ action: "set", command: "quick-find", binding: "Mod+L", takenFrom: [] }, expect.objectContaining({ id: "quick-find" })));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("refuses the key with a line of its own when the check fails", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const { container } = render(<Harness refuse={() => Promise.reject(new Error("no answer"))} onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}l{/Meta}");

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Could not check this shortcut.");
      expect(anchored(container, "quick-find")).toContainElement(alert);
      expect(onChange).not.toHaveBeenCalled();
    });

    it("follows the row's latest attempt when an earlier check answers last", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      let answerFirst: (reason: string | undefined) => void = () => {};
      const refuse = (_item: ShortcutItem, binding: string) =>
        binding === "Mod+W" ? new Promise<string | undefined>((resolve) => (answerFirst = resolve)) : Promise.resolve(undefined);
      render(<Harness refuse={refuse} onChange={onChange} />);

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}w{/Meta}");
      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}l{/Meta}");
      await settle();
      await act(async () => answerFirst("⌘W belongs to the window."));

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith({ action: "set", command: "quick-find", binding: "Mod+L", takenFrom: [] }, expect.objectContaining({ id: "quick-find" }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("stays while another row changes", async () => {
      const user = userEvent.setup();
      render(<Harness refuse={refuse} />);
      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}w{/Meta}");

      await user.click(recorder("New Task"));
      await user.keyboard("{Meta>}l{/Meta}");
      await settle();

      expect(screen.getByRole("alert")).toHaveTextContent("⌘W belongs to the window.");
    });
  });

  describe("Remove and Reset", () => {
    it("hands null for Remove with no commands to take anything from", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);

      await user.click(screen.getByRole("button", { name: "Remove shortcut for New Task" }));

      expect(onChange).toHaveBeenCalledWith({ action: "clear", command: "new-task" }, expect.objectContaining({ id: "new-task" }));
    });

    it("hands a default nobody else holds over straight away", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      const groups: ShortcutGroup[] = [{ id: "main", title: "Main", rows: [NEW_TASK, QUICK_FIND] }];
      render(<Harness groups={groups} onChange={onChange} />);

      await user.click(screen.getByRole("button", { name: "Reset Quick Find" }));

      expect(onChange).toHaveBeenCalledWith({ action: "reset", command: "quick-find", takenFrom: [] }, expect.objectContaining({ id: "quick-find" }));
    });

    it("asks first when another command holds the default", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);

      await user.click(screen.getByRole("button", { name: "Reset Quick Find" }));

      expect(screen.getByRole("alertdialog", { name: "⌘K is used by “Command Palette”" })).toBeInTheDocument();
      expect(onChange).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Reassign" }));
      await waitFor(() => expect(onChange).toHaveBeenCalledWith({ action: "reset", command: "quick-find", takenFrom: ["palette"] }, expect.objectContaining({ id: "quick-find" })));
    });

    it("calls nothing when the question about the default is cancelled", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);

      await user.click(screen.getByRole("button", { name: "Reset Quick Find" }));
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await settle();

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("removable", () => {
    it("offers no Remove for an item that must keep a key", () => {
      const groups: ShortcutGroup[] = [{ id: "main", title: "Main", rows: [{ ...NEW_TASK, removable: false }, ARCHIVE] }];
      render(<Harness groups={groups} />);

      expect(screen.queryByRole("button", { name: "Remove shortcut for New Task" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove shortcut for Archive" })).toBeInTheDocument();
    });
  });

  describe("filter", () => {
    it("shows a field named Search shortcuts", () => {
      render(<Harness />);

      expect(filter()).toHaveAttribute("placeholder", "Search commands");
    });

    it("matches the title", async () => {
      const user = userEvent.setup();
      render(<Harness />);

      await user.type(filter(), "quick");

      expect(screen.getByText("Quick Find")).toBeInTheDocument();
      expect(screen.queryByText("New Task")).not.toBeInTheDocument();
      expect(screen.queryByText("Archive")).not.toBeInTheDocument();
    });

    it("matches the description", async () => {
      const user = userEvent.setup();
      render(<Harness />);

      await user.type(filter(), "away");

      expect(screen.getByText("Archive")).toBeInTheDocument();
      expect(screen.queryByText("New Task")).not.toBeInTheDocument();
    });

    it("matches the group title", async () => {
      const user = userEvent.setup();
      render(<Harness />);

      await user.type(filter(), "system");

      expect(screen.getByText("Quit Notebook")).toBeInTheDocument();
      expect(screen.queryByText("New Task")).not.toBeInTheDocument();
    });

    it("hides a group without a hit", async () => {
      const user = userEvent.setup();
      render(<Harness />);

      await user.type(filter(), "archive");

      expect(screen.getByRole("region", { name: "In the main window" })).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "System" })).not.toBeInTheDocument();
    });

    it("keeps the order of rows and groups instead of ranking the hits", async () => {
      const user = userEvent.setup();
      const groups: ShortcutGroup[] = [
        { id: "sharing", title: "Sharing", rows: [{ id: "share", title: "Share Task", binding: "Mod+S", defaultBinding: "Mod+S" }] },
        { id: "boards", title: "Boards", rows: [{ id: "board", title: "Task Board", binding: "Mod+B", defaultBinding: "Mod+B" }] },
      ];
      render(<Harness groups={groups} />);

      await user.type(filter(), "task");

      const names = screen.getAllByRole("button", { name: /^Record shortcut for/ }).map((button) => button.getAttribute("aria-label"));
      expect(names).toEqual(["Record shortcut for Share Task", "Record shortcut for Task Board"]);
      expect(screen.getAllByRole("region").map((region) => region.getAttribute("aria-label"))).toEqual(["Sharing", "Boards"]);
    });

    it("shows a line when nothing matches", async () => {
      const user = userEvent.setup();
      render(<Harness />);

      await user.type(filter(), "zzzz");

      expect(screen.getByRole("status")).toHaveTextContent("No matching commands.");
      expect(screen.queryByRole("region")).not.toBeInTheDocument();
    });

    it("brings every row back when the field is cleared", async () => {
      const user = userEvent.setup();
      render(<Harness />);
      await user.type(filter(), "zzzz");

      await user.clear(filter());

      expect(screen.getByText("New Task")).toBeInTheDocument();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("records on a narrowed row like on any other", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);
      await user.type(filter(), "quick");

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}l{/Meta}");

      expect(onChange).toHaveBeenCalledWith({ action: "set", command: "quick-find", binding: "Mod+L", takenFrom: [] }, expect.objectContaining({ id: "quick-find" }));
    });

    it("shows no field with filter={false}", () => {
      render(<Harness filter={false} />);

      expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
      expect(screen.getByText("New Task")).toBeInTheDocument();
    });
  });

  describe("onRecordingChange", () => {
    it("tells when a row starts and stops recording", async () => {
      const user = userEvent.setup();
      const phases: boolean[] = [];
      render(<Harness onRecordingChange={(recording) => phases.push(recording)} />);

      await user.click(recorder("New Task"));
      expect(phases).toEqual([true]);
      await user.keyboard("{Escape}");

      expect(phases).toEqual([true, false]);
    });
  });

  describe("texts", () => {
    it("shows the texts the app passes for the page and the rows", async () => {
      const user = userEvent.setup();
      render(
        <Harness
          texts={{
            filter: "Befehle suchen",
            filterPlaceholder: "Befehl",
            noResults: "Keine passenden Befehle.",
            record: (command) => `${command} aufnehmen`,
          }}
        />,
      );

      expect(screen.getByRole("searchbox", { name: "Befehle suchen" })).toHaveAttribute("placeholder", "Befehl");
      expect(screen.getByRole("button", { name: "New Task aufnehmen" })).toBeInTheDocument();

      await user.type(screen.getByRole("searchbox", { name: "Befehle suchen" }), "zzzz");
      expect(screen.getByRole("status")).toHaveTextContent("Keine passenden Befehle.");
    });

    it("asks the question in the app's texts", async () => {
      const user = userEvent.setup();
      render(
        <Harness
          texts={{
            usedBy: (keys, holders) => `${keys} gehört ${holders.join(", ")}`,
            reassignText: (command) => `${command} die Taste geben?`,
            reassign: "Neu zuweisen",
          }}
        />,
      );

      await user.click(recorder("Quick Find"));
      await user.keyboard("{Meta>}e{/Meta}");

      expect(screen.getByRole("alertdialog", { name: "⌘E gehört Archive" })).toHaveAccessibleDescription("Quick Find die Taste geben?");
      expect(screen.getByRole("button", { name: "Neu zuweisen" })).toBeInTheDocument();
    });
  });
});
