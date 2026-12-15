import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiagnosticsGroups, resetToasts, shownToasts, type DiagnosticGroup } from "../index";

const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
}

afterEach(() => {
  resetToasts();
  if (original) Object.defineProperty(navigator, "clipboard", original);
  else Reflect.deleteProperty(navigator, "clipboard");
});

const GROUPS: DiagnosticGroup[] = [
  {
    title: "Storage",
    anchor: "status-storage",
    rows: [
      { label: "Index", value: "3 workspaces", tone: "ok" },
      { label: "Cache", value: "…/cache/notes", copyText: "/srv/example/cache/notes" },
    ],
  },
  { title: "Sync", rows: [{ label: "Last run", value: "2 days ago", tone: "warning" }] },
];

describe("DiagnosticsGroups", () => {
  it("shows a group per topic under its title", () => {
    render(<DiagnosticsGroups groups={GROUPS} />);

    expect(within(screen.getByRole("region", { name: "Storage" })).getByText("Index")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Sync" })).getByText("Last run")).toBeInTheDocument();
  });

  it("shows each row's label and value", () => {
    render(<DiagnosticsGroups groups={GROUPS} />);

    expect(screen.getByText("Cache")).toBeInTheDocument();
    expect(screen.getByText("…/cache/notes")).toBeInTheDocument();
    expect(screen.getByText("3 workspaces")).toBeInTheDocument();
  });

  it("shows the icon of a row's tone", () => {
    render(<DiagnosticsGroups groups={GROUPS} />);

    expect(within(screen.getByRole("button", { name: /3 workspaces/ })).getByRole("img", { name: "OK" })).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /2 days ago/ })).getByRole("img", { name: "Warning" })).toBeInTheDocument();
  });

  it("shows a row's description under its label", () => {
    const groups: DiagnosticGroup[] = [{ title: "Storage", rows: [{ label: "Index", description: "Lets the search find notes.", value: "3 workspaces" }, { label: "Cache", value: "120 files" }] }];
    render(<DiagnosticsGroups groups={groups} />);

    const description = screen.getByText("Lets the search find notes.");
    expect(description).toBeInTheDocument();
    expect(screen.getByText("Index").compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/Lets the search/)).toHaveLength(1);
  });

  it("marks a group with an anchor as one whose rows come from data", () => {
    render(<DiagnosticsGroups groups={GROUPS} />);

    const storage = screen.getByRole("region", { name: "Storage" });
    expect(storage).toHaveAttribute("data-anchor", "status-storage");
    expect(storage).toHaveAttribute("data-list");
  });

  it("carries a row's anchor as data-anchor on that row", () => {
    const groups: DiagnosticGroup[] = [
      {
        title: "Storage",
        rows: [
          { label: "Index", value: "3 workspaces", anchor: "status-index" },
          { label: "Cache", value: "120 files" },
        ],
      },
    ];
    render(<DiagnosticsGroups groups={groups} />);

    expect(screen.getByText("Index").closest("[data-anchor]")).toHaveAttribute("data-anchor", "status-index");
    expect(screen.getByText("Cache").closest("[data-anchor]")).toBeNull();
  });

  it("shows nothing for no groups", () => {
    const { container } = render(<DiagnosticsGroups groups={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  describe("groups without rows", () => {
    it("leaves out a group with neither rows, empty text nor action", () => {
      render(<DiagnosticsGroups groups={[{ title: "Connections", rows: [] }, GROUPS[1]]} />);

      expect(screen.queryByRole("region", { name: "Connections" })).not.toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Sync" })).toBeInTheDocument();
    });

    it("shows its empty text in the card", () => {
      render(<DiagnosticsGroups groups={[{ title: "Connections", rows: [], empty: "No open connections." }]} />);

      expect(within(screen.getByRole("region", { name: "Connections" })).getByText("No open connections.")).toBeInTheDocument();
    });

    it("does not show the empty text while the group has rows", () => {
      render(<DiagnosticsGroups groups={[{ title: "Sync", empty: "Nothing yet.", rows: GROUPS[1].rows }]} />);

      expect(screen.queryByText("Nothing yet.")).not.toBeInTheDocument();
      expect(screen.getByText("Last run")).toBeInTheDocument();
    });

    it("is drawn for its action alone", () => {
      const groups: DiagnosticGroup[] = [{ title: "Connections", rows: [], action: <button type="button">Refresh</button> }];
      render(<DiagnosticsGroups groups={groups} />);

      expect(within(screen.getByRole("region", { name: "Connections" })).getByRole("button", { name: "Refresh" })).toBeInTheDocument();
    });
  });

  describe("group action", () => {
    it("sits after the rows at the group's foot", async () => {
      const user = userEvent.setup();
      const onRefresh = vi.fn();
      const groups: DiagnosticGroup[] = [
        { title: "Sync", rows: GROUPS[1].rows, action: <button type="button" onClick={onRefresh}>Refresh</button> },
      ];
      render(<DiagnosticsGroups groups={groups} />);

      const refresh = screen.getByRole("button", { name: "Refresh" });
      expect(screen.getByText("Last run").compareDocumentPosition(refresh) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await user.click(refresh);
      expect(onRefresh).toHaveBeenCalled();
    });
  });

  describe("copying", () => {
    it("copies a value on a click and says so in a toast", async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      stubClipboard(writeText);
      render(<DiagnosticsGroups groups={GROUPS} />);

      await user.click(screen.getByRole("button", { name: /3 workspaces/ }));

      await waitFor(() => expect(shownToasts()).toEqual([expect.objectContaining({ kind: "success", message: "Copied Index" })]));
      expect(writeText).toHaveBeenCalledWith("3 workspaces");
    });

    it("copies copyText in place of the shown value", async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      stubClipboard(writeText);
      render(<DiagnosticsGroups groups={GROUPS} />);

      await user.click(screen.getByRole("button", { name: /…\/cache\/notes/ }));

      await waitFor(() => expect(shownToasts()).toHaveLength(1));
      expect(writeText).toHaveBeenCalledWith("/srv/example/cache/notes");
    });

    it("says in the app's texts that copying failed", async () => {
      const user = userEvent.setup();
      stubClipboard(vi.fn().mockRejectedValue(new Error("denied")));
      render(<DiagnosticsGroups groups={GROUPS} texts={{ copyFailed: "Kopieren fehlgeschlagen", clickToCopy: "Zum Kopieren klicken" }} />);

      expect(screen.getByRole("button", { name: /3 workspaces/ })).toHaveAttribute("title", "Zum Kopieren klicken");
      await user.click(screen.getByRole("button", { name: /3 workspaces/ }));

      await waitFor(() => expect(shownToasts()).toEqual([expect.objectContaining({ kind: "error", message: "Kopieren fehlgeschlagen" })]));
    });
  });

  describe("action", () => {
    it("renders after the value and works on its own", async () => {
      const user = userEvent.setup();
      const onRepair = vi.fn();
      const groups: DiagnosticGroup[] = [
        {
          title: "Storage",
          rows: [
            {
              label: "Index",
              value: "Out of date",
              tone: "error",
              action: (
                <button type="button" onClick={onRepair}>
                  Rebuild Index
                </button>
              ),
            },
          ],
        },
      ];
      render(<DiagnosticsGroups groups={groups} />);

      const rebuild = screen.getByRole("button", { name: "Rebuild Index" });
      expect(screen.getByRole("button", { name: /Out of date/ }).compareDocumentPosition(rebuild) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

      await user.click(rebuild);
      expect(onRepair).toHaveBeenCalled();
      expect(shownToasts()).toEqual([]);
    });

    it("is left out for a row without one", () => {
      render(<DiagnosticsGroups groups={GROUPS} />);

      expect(within(screen.getByRole("region", { name: "Sync" })).getAllByRole("button")).toHaveLength(1);
    });
  });
});
