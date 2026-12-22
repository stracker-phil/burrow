import { render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  recordCommand,
  recordUsage,
  recorded,
  resetOverlays,
  runVia,
  setUsageRecorder,
  useOverlay,
  useRecordedOverlays,
  useRecordedView,
  type OverlayKind,
  type UsageEvent,
} from "../index";

function recordInto() {
  const events: UsageEvent[] = [];
  setUsageRecorder((event) => {
    events.push(event);
  });
  return events;
}

beforeEach(() => {
  setUsageRecorder(null);
  resetOverlays();
});

afterEach(() => {
  setUsageRecorder(null);
  resetOverlays();
});

describe("recordCommand", () => {
  it("records a command as run by its key when nothing says otherwise", () => {
    const events = recordInto();

    recordCommand("view.next");

    expect(events).toEqual([{ event: "command", id: "view.next", via: "key" }]);
  });

  it("records the origin of the surrounding runVia", () => {
    const events = recordInto();

    runVia("palette", () => recordCommand("view.next"));

    expect(events).toEqual([{ event: "command", id: "view.next", via: "palette" }]);
  });

  it("records nothing inside runVia(null), where the Rust side recorded the command already", () => {
    const events = recordInto();

    runVia(null, () => recordCommand("view.next"));

    expect(events).toEqual([]);
  });

  it("returns to key after a runVia, even when its callback throws", () => {
    const events = recordInto();

    expect(() =>
      runVia("palette", () => {
        throw new Error("Boom");
      }),
    ).toThrow("Boom");
    recordCommand("view.next");

    expect(events).toEqual([{ event: "command", id: "view.next", via: "key" }]);
  });

  it("returns what the callback returns", () => {
    expect(runVia("palette", () => 42)).toBe(42);
  });
});

describe("recorded", () => {
  it("records the command each time it runs, then runs it", () => {
    const events = recordInto();
    const ran: string[] = [];
    const command = recorded({ id: "note.archive", title: "Archive", run: () => void ran.push("archive") });

    void command.run();
    runVia("palette", () => void command.run());

    expect(ran).toEqual(["archive", "archive"]);
    expect(events).toEqual([
      { event: "command", id: "note.archive", via: "key" },
      { event: "command", id: "note.archive", via: "palette" },
    ]);
  });

  it("keeps everything else of the command", () => {
    const command = { id: "view.zoom", title: "Zoom", defaultBinding: "Mod+=", repeatable: true, run: () => {} };
    const { run: _run, ...rest } = recorded(command);
    const { run: _original, ...expected } = command;
    expect(rest).toEqual(expected);
  });

  it("passes on what the run returns", async () => {
    const command = recorded({ id: "note.save", run: () => Promise.reject(new Error("disk full")) });
    await expect(command.run()).rejects.toThrow("disk full");
  });
});

describe("recordUsage", () => {
  it("hands the event to the recorder as given", () => {
    const events = recordInto();

    recordUsage({ event: "error", kind: "io" });

    expect(events).toEqual([{ event: "error", kind: "io" }]);
  });

  it("swallows a rejected record so the page never fails over its log", async () => {
    setUsageRecorder(() => Promise.reject(new Error("Disk full")));
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);

    expect(() => recordUsage({ event: "view", route: "issue" })).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));

    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("swallows a recorder that throws", () => {
    setUsageRecorder(() => {
      throw new Error("Disk full");
    });

    expect(() => recordUsage({ event: "view", route: "issue" })).not.toThrow();
    expect(() => recordCommand("view.next")).not.toThrow();
  });

  it("records nothing and does not throw when no recorder is set", () => {
    expect(() => recordUsage({ event: "quit" })).not.toThrow();
    expect(() => recordCommand("view.next")).not.toThrow();
  });

  it("stops recording once the recorder is removed", () => {
    const events = recordInto();
    setUsageRecorder(null);

    recordUsage({ event: "quit" });

    expect(events).toEqual([]);
  });
});

describe("useRecordedView", () => {
  it("records the route when it is shown", () => {
    const events = recordInto();

    renderHook(() => useRecordedView("list/board"));

    expect(events).toEqual([{ event: "view", route: "list/board" }]);
  });

  it("records again when the route changes, and not for a re-render of the same route", () => {
    const events = recordInto();
    const view = renderHook(({ route }) => useRecordedView(route), { initialProps: { route: "list/board" } });

    view.rerender({ route: "list/board" });
    view.rerender({ route: "issue" });

    expect(events).toEqual([
      { event: "view", route: "list/board" },
      { event: "view", route: "issue" },
    ]);
  });

  it("records a route again when it comes back after a null route", () => {
    const events = recordInto();
    const view = renderHook<void, { route: string | null }>(({ route }) => useRecordedView(route), { initialProps: { route: "list/board" } });

    view.rerender({ route: null });
    view.rerender({ route: "list/board" });

    expect(events).toEqual([
      { event: "view", route: "list/board" },
      { event: "view", route: "list/board" },
    ]);
  });

  it("records once more when the view is shown again after it was closed", () => {
    const events = recordInto();
    renderHook(() => useRecordedView("list/board")).unmount();

    renderHook(() => useRecordedView("list/board"));

    expect(events).toHaveLength(2);
  });

  it("records nothing for a null route", () => {
    const events = recordInto();

    renderHook(() => useRecordedView(null));

    expect(events).toEqual([]);
  });
});

describe("useRecordedOverlays", () => {
  function Shown({ kind }: { kind: OverlayKind }) {
    useOverlay(kind);
    return null;
  }

  function Page({ open, kind }: { open: boolean; kind: OverlayKind }) {
    useRecordedOverlays();
    return open ? <Shown kind={kind} /> : null;
  }

  it.each<OverlayKind>(["sheet", "popover"])("records a %s opening and then closing, with its kind", (kind) => {
    const events = recordInto();
    const page = render(<Page open={false} kind={kind} />);
    expect(events).toEqual([]);

    page.rerender(<Page open kind={kind} />);
    page.rerender(<Page open={false} kind={kind} />);

    expect(events).toEqual([
      { event: "overlay", kind, action: "open" },
      { event: "overlay", kind, action: "close" },
    ]);
  });

  it("ignores a float such as a tooltip", () => {
    const events = recordInto();
    const page = render(<Page open={false} kind="float" />);

    page.rerender(<Page open kind="float" />);
    page.rerender(<Page open={false} kind="float" />);

    expect(events).toEqual([]);
  });
});
