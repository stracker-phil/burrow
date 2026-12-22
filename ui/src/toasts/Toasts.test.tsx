import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openOverlays, resetOverlays, resetToasts, toast, Toasts } from "../index";

const show = (...args: Parameters<typeof toast>) => act(() => void toast(...args));
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const slotOf = (text: string) => screen.getByText(text).closest("[aria-hidden='true']");
const floats = () => openOverlays().filter((overlay) => overlay.kind === "float");

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  delete (document as { visibilityState?: unknown }).visibilityState;
  resetToasts();
  resetOverlays();
});

describe("Toasts", () => {
  it("renders nothing while there are no toasts", () => {
    render(<Toasts />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a toast raised after it rendered", () => {
    render(<Toasts />);

    show("info", "Sync is paused");

    expect(screen.getByRole("status")).toHaveTextContent("Sync is paused");
  });

  it("shows an error toast as an alert with a title and its message", () => {
    toast("error", "Could not save");

    render(<Toasts />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong");
    expect(alert).toHaveTextContent("Could not save");
  });

  it("shows success and info toasts as status messages", () => {
    toast("success", "Saved the filter");
    toast("info", "Sync is paused");

    render(<Toasts />);

    expect(screen.getAllByRole("status").map((item) => item.textContent)).toEqual(["Saved the filter", "Sync is paused"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("lists toasts in the order they came, so the column that grows upward shows the newest on top", () => {
    toast("success", "First saved");
    toast("info", "Second saved");

    render(<Toasts />);

    expect(screen.getAllByRole("status").map((item) => item.textContent)).toEqual(["First saved", "Second saved"]);
  });

  describe("repeated toasts", () => {
    it("shows an identical info toast once with a count", () => {
      render(<Toasts />);

      show("info", "Sync is paused");
      show("info", "Sync is paused");
      show("info", "Sync is paused");

      expect(screen.getAllByRole("status")).toHaveLength(1);
      expect(screen.getByRole("status")).toHaveTextContent("×3");
    });

    it("shows the count in the title of a repeated error", () => {
      toast("error", "Disk full");
      toast("error", "Disk full");

      render(<Toasts />);

      expect(screen.getAllByRole("alert")).toHaveLength(1);
      expect(screen.getByText("Something went wrong (×2)")).toBeInTheDocument();
    });
  });

  describe("an error's headline", () => {
    it("drops a leading 'Unexpected error: ' and offers no Details for a single line", () => {
      toast("error", "Unexpected error: Board not found");

      render(<Toasts />);

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("Board not found");
      expect(alert).not.toHaveTextContent("Unexpected error");
      expect(within(alert).queryByRole("button", { name: "Details" })).not.toBeInTheDocument();
    });

    it("cuts a long first line to 160 characters and keeps the whole line under Details", async () => {
      const long = `${"a".repeat(200)}END`;
      toast("error", long);
      render(<Toasts />);

      expect(screen.getByText(`${"a".repeat(157)}…`)).toBeInTheDocument();
      expect(screen.queryByText(/END/)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Details" }));

      expect(screen.getByText(long)).toBeInTheDocument();
    });
  });

  describe("an error with more lines than a headline", () => {
    const showLong = () => {
      toast("error", "Could not save\nDisk full\nraw trace");
      render(<Toasts />);
    };

    it("keeps the headline and offers Details", () => {
      showLong();

      expect(screen.getByText("Could not save")).toBeInTheDocument();
      expect(screen.queryByText(/raw trace/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Details" })).toHaveAttribute("aria-expanded", "false");
    });

    it("renames the toggle Hide details when opened and shows the details above the message", async () => {
      showLong();

      await userEvent.click(screen.getByRole("button", { name: "Details" }));

      expect(screen.getByRole("button", { name: "Hide details" })).toHaveAttribute("aria-expanded", "true");
      const details = screen.getByText(/raw trace/);
      expect(details.textContent).toBe("Disk full\nraw trace");
      expect(details.compareDocumentPosition(screen.getByText("Could not save")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("hides the details again and names the toggle Details", async () => {
      showLong();
      await userEvent.click(screen.getByRole("button", { name: "Details" }));

      await userEvent.click(screen.getByRole("button", { name: "Hide details" }));

      expect(screen.queryByText(/raw trace/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Details" })).toHaveAttribute("aria-expanded", "false");
    });
  });

  describe("dismissing", () => {
    it("removes a toast at once with its Dismiss button while the pointer is elsewhere, keeping the others", async () => {
      toast("info", "First note");
      toast("info", "Second note");
      render(<Toasts />);
      const first = screen.getByText("First note").closest("[role=status]") as HTMLElement;

      await act(async () => within(first).getByRole("button", { name: "Dismiss" }).click());

      expect(screen.queryByText("First note")).not.toBeInTheDocument();
      expect(screen.getByText("Second note")).toBeInTheDocument();
    });

    it("stops announcing a toast that is dismissed with the pointer over it", async () => {
      toast("error", "Could not save");
      render(<Toasts />);

      await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("auto dismiss", () => {
    async function showFor(kind: "success" | "info" | "error", ms: number, action?: { label: string; run: () => void; ttlMs?: number }) {
      toast(kind, "Something to read", action);
      render(<Toasts />);
      await advance(ms - 1);
      const before = screen.queryByText("Something to read") !== null;
      await advance(1);
      return { before, after: screen.queryByText("Something to read") !== null };
    }

    it.each([
      ["success", 2500],
      ["info", 4000],
      ["error", 8000],
    ] as const)("removes a %s toast after %i ms", async (kind, ms) => {
      vi.useFakeTimers();
      try {
        const { before, after } = await showFor(kind, ms);

        expect(before).toBe(true);
        expect(after).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it("keeps a toast with an action for 10 seconds, whatever its kind", async () => {
      vi.useFakeTimers();
      try {
        const { before, after } = await showFor("info", 10_000, { label: "Undo", run: vi.fn() });

        expect(before).toBe(true);
        expect(after).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([30_000, 2000])("keeps a toast with an action for its own ttlMs of %i ms", async (ttlMs) => {
      vi.useFakeTimers();
      try {
        const { before, after } = await showFor("success", ttlMs, { label: "Undo", run: vi.fn(), ttlMs });

        expect(before).toBe(true);
        expect(after).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it("starts the time again when the same message is raised again", async () => {
      vi.useFakeTimers();
      try {
        toast("info", "Sync is paused");
        render(<Toasts />);
        await advance(3000);

        show("info", "Sync is paused");
        await advance(3000);

        expect(screen.getByText("Sync is paused")).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("while the document is hidden", () => {
    it("keeps a toast past its time", async () => {
      vi.useFakeTimers();
      try {
        setVisibility("hidden");
        toast("info", "Backup finished");
        render(<Toasts />);

        await advance(60_000);

        expect(screen.getByText("Backup finished")).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it("dismisses the toast once visible again, after the time that was left", async () => {
      vi.useFakeTimers();
      try {
        toast("info", "Backup finished");
        render(<Toasts />);
        await advance(3000);
        act(() => setVisibility("hidden"));
        await advance(60_000);

        act(() => setVisibility("visible"));
        await advance(999);
        expect(screen.getByText("Backup finished")).toBeInTheDocument();
        await advance(1);

        expect(screen.queryByText("Backup finished")).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it("restarts the full time when the same message is raised again", async () => {
      vi.useFakeTimers();
      try {
        toast("info", "Backup finished");
        render(<Toasts />);
        await advance(3000);

        show("info", "Backup finished");
        await advance(3999);
        expect(screen.getByText("Backup finished")).toBeInTheDocument();
        await advance(1);

        expect(screen.queryByText("Backup finished")).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("while someone reads or reaches for it", () => {
    const stackOf = (text: string) => screen.getByText(text).closest(".toasts") as HTMLElement;

    it("keeps a toast past its time while the pointer is over the stack", async () => {
      vi.useFakeTimers();
      try {
        toast("success", "Saved the filter");
        render(<Toasts />);
        act(() => void stackOf("Saved the filter").dispatchEvent(new PointerEvent("pointerover", { bubbles: true })));

        await advance(60_000);

        expect(screen.getByRole("status")).toHaveTextContent("Saved the filter");
      } finally {
        vi.useRealTimers();
      }
    });

    it("dismisses it after the time that was left once the pointer leaves", async () => {
      vi.useFakeTimers();
      try {
        toast("info", "Backup finished");
        render(<Toasts />);
        await advance(3000);
        const stack = stackOf("Backup finished");
        act(() => void stack.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })));
        await advance(60_000);

        act(() => void stack.dispatchEvent(new PointerEvent("pointerout", { bubbles: true })));
        await advance(999);
        expect(screen.getByText("Backup finished")).toBeInTheDocument();
        await advance(1);

        expect(screen.queryByText("Backup finished")).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it("keeps a toast past its time while the focus is inside it", async () => {
      vi.useFakeTimers();
      try {
        toast("success", "Moved to Done", { label: "Undo", run: vi.fn() });
        render(<Toasts />);
        act(() => screen.getByRole("button", { name: "Undo" }).focus());

        await advance(60_000);

        expect(screen.getByText("Moved to Done")).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it("runs the time again once the focus leaves the toast", async () => {
      vi.useFakeTimers();
      try {
        toast("success", "Moved to Done", { label: "Undo", run: vi.fn() });
        render(<Toasts />);
        act(() => screen.getByRole("button", { name: "Undo" }).focus());
        await advance(60_000);

        act(() => screen.getByRole("button", { name: "Undo" }).blur());
        await advance(10_000);

        expect(screen.queryByText("Moved to Done")).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });

    it("keeps an error past its time while its details are open", async () => {
      vi.useFakeTimers();
      try {
        toast("error", "Could not sync\nstack line 1");
        render(<Toasts />);
        act(() => screen.getByRole("button", { name: "Details" }).click());
        act(() => screen.getByRole("button", { name: "Hide details" }).blur());

        await advance(60_000);

        expect(screen.getByText("stack line 1")).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("an action", () => {
    it("shows its label, runs it on click and dismisses the toast", async () => {
      const run = vi.fn();
      toast("success", "Moved to Done", { label: "Change back to To Do", run });
      render(<Toasts />);

      await userEvent.click(screen.getByRole("button", { name: "Change back to To Do" }));

      expect(run).toHaveBeenCalled();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("leaves a toast without one with only its Dismiss button", () => {
      toast("info", "Plain");

      render(<Toasts />);

      expect(within(screen.getByRole("status")).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Dismiss"]);
    });
  });

  describe("while the pointer is over the stack", () => {
    const showTwo = (run = vi.fn()) => {
      toast("success", "Subscription deleted", { label: "Undo", run });
      toast("info", "Backup finished");
      return run;
    };
    const statuses = () => screen.getAllByRole("status").map((item) => item.textContent);

    it("keeps a dismissed toast's slot, hidden and without a role", async () => {
      const run = showTwo();
      render(<Toasts />);

      await userEvent.click(screen.getByRole("button", { name: "Undo" }));

      expect(run).toHaveBeenCalled();
      const slot = slotOf("Subscription deleted");
      expect(slot).not.toBeNull();
      expect(slot).not.toHaveAttribute("role");
      expect(statuses()).toEqual(["Backup finished"]);
    });

    it("leaves the other toasts where they are", async () => {
      showTwo();
      const { container } = render(<Toasts />);

      await userEvent.click(screen.getByRole("button", { name: "Undo" }));

      const order = Array.from(container.firstElementChild?.children ?? []).map((slot) => slot.textContent ?? "");
      expect(order.findIndex((text) => text.includes("Subscription deleted"))).toBeLessThan(order.findIndex((text) => text.includes("Backup finished")));
    });

    it("adds a new toast after the kept slots", async () => {
      showTwo();
      render(<Toasts />);
      await userEvent.click(screen.getByRole("button", { name: "Undo" }));

      show("info", "Export finished");

      expect(statuses()).toEqual(["Backup finished", "Export finished"]);
      expect(slotOf("Subscription deleted")).not.toBeNull();
    });

    it("keeps a dismissed slot however long the pointer stays", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        showTwo();
        render(<Toasts />);
        await userEvent.click(screen.getByRole("button", { name: "Undo" }));

        await advance(60_000);

        expect(slotOf("Subscription deleted")).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not count a dismissed slot as an open overlay", async () => {
      showTwo();
      render(<Toasts />);
      expect(floats()).toHaveLength(2);

      await userEvent.click(screen.getByRole("button", { name: "Undo" }));

      expect(floats()).toHaveLength(1);
    });

    it("removes the dismissed slots once the pointer leaves", async () => {
      showTwo();
      const { container } = render(<Toasts />);
      await userEvent.click(screen.getByRole("button", { name: "Undo" }));

      await userEvent.unhover(container.firstElementChild as HTMLElement);

      expect(screen.queryByText("Subscription deleted")).not.toBeInTheDocument();
      expect(statuses()).toEqual(["Backup finished"]);
    });
  });

  describe("overlays", () => {
    it("registers a float overlay with the toast as its element while it shows", () => {
      toast("info", "Backup finished");

      render(<Toasts />);

      expect(floats().map((overlay) => overlay.element)).toEqual([screen.getByRole("status")]);
    });

    it("registers none once the toast is gone", async () => {
      toast("info", "Backup finished");
      render(<Toasts />);

      await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));

      expect(floats()).toEqual([]);
    });
  });

  describe("texts", () => {
    const german = { somethingWrong: "Etwas ist schiefgelaufen", details: "Details", hideDetails: "Details ausblenden", dismiss: "Schließen" };

    it("uses English by default", async () => {
      toast("error", "Could not save\nDisk full");
      render(<Toasts />);

      expect(screen.getByText("Something went wrong")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Details" }));
      expect(screen.getByRole("button", { name: "Hide details" })).toBeInTheDocument();
    });

    it("shows the texts it is given instead", async () => {
      toast("error", "Konnte nicht speichern\nDatenträger voll");
      render(<Toasts texts={german} />);

      expect(screen.getByText("Etwas ist schiefgelaufen")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Schließen" })).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Details" }));
      expect(screen.getByRole("button", { name: "Details ausblenden" })).toBeInTheDocument();
      expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();
    });

    it("keeps the default for every text that is not given", async () => {
      toast("error", "Could not save\nDisk full");
      render(<Toasts texts={{ dismiss: "Close" }} />);

      expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
      expect(screen.getByText("Something went wrong")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Details" }));
      expect(screen.getByRole("button", { name: "Hide details" })).toBeInTheDocument();
    });
  });
});
