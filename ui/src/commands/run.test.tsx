import { act, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canRunPageCommand,
  closeMenu,
  installPageKeys,
  isMenuOpen,
  MenuHost,
  openMenu,
  registerPageCommands,
  registerPageScope,
  resetOverlays,
  resetPageCommands,
  runPageCommand,
  setPageCommandErrorHandler,
  useOverlay,
  type OverlayKind,
  type PageCommand,
  type RunPageCommandOptions,
} from "../index";

beforeEach(() => {
  resetPageCommands();
  resetOverlays();
});

afterEach(() => {
  act(() => {
    closeMenu();
    resetOverlays();
  });
});

function OverlayProbe({ kind }: { kind: OverlayKind }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay(kind, ref, true);
  return <div ref={ref}>{kind} overlay</div>;
}

const command = (id: string, extra: Partial<PageCommand> = {}): PageCommand => ({
  id,
  title: `Title of ${id}`,
  run: () => {},
  ...extra,
});

interface Case {
  name: string;
  command?: Partial<PageCommand>;
  registered?: boolean;
  scopeActive?: boolean;
  overlay?: OverlayKind;
  options?: RunPageCommandOptions;
  expected: boolean;
}

const cases: Case[] = [
  { name: "runs a registered command", expected: true },
  { name: "does nothing for an unknown id", registered: false, expected: false },
  { name: "does nothing while when is false", command: { when: () => false }, expected: false },
  { name: "runs while when is true", command: { when: () => true }, expected: true },
  { name: "does nothing in an inactive scope", command: { scope: "canvas" }, scopeActive: false, expected: false },
  { name: "runs in an active scope", command: { scope: "canvas" }, scopeActive: true, expected: true },
  { name: "does nothing under an open sheet", overlay: "sheet", expected: false },
  { name: "does nothing under an open popover", overlay: "popover", expected: false },
  { name: "runs while only a float is open", overlay: "float", expected: true },
  { name: "runs under a sheet when the command is aboveOverlays", command: { aboveOverlays: true }, overlay: "sheet", expected: true },
  { name: "runs under a sheet when the request is fromOverlay", options: { fromOverlay: true }, overlay: "sheet", expected: true },
  { name: "runs under a sheet when the request is fromMenuBar", options: { fromMenuBar: true }, overlay: "sheet", expected: true },
  { name: "runs under a popover when the request is fromMenuBar", options: { fromMenuBar: true }, overlay: "popover", expected: true },
  { name: "does nothing under a sheet when neither option is set", options: {}, overlay: "sheet", expected: false },
  {
    name: "honours when under an overlay when fromMenuBar",
    command: { when: () => false },
    options: { fromMenuBar: true },
    overlay: "sheet",
    expected: false,
  },
  {
    name: "honours the scope under an overlay when fromMenuBar",
    command: { scope: "canvas" },
    scopeActive: false,
    options: { fromMenuBar: true },
    overlay: "sheet",
    expected: false,
  },
  {
    name: "honours when under an overlay when fromOverlay",
    command: { when: () => false },
    options: { fromOverlay: true },
    overlay: "sheet",
    expected: false,
  },
  {
    name: "honours the scope under an overlay when fromOverlay",
    command: { scope: "canvas" },
    scopeActive: false,
    options: { fromOverlay: true },
    overlay: "sheet",
    expected: false,
  },
  {
    name: "honours when under an overlay when aboveOverlays",
    command: { aboveOverlays: true, when: () => false },
    overlay: "sheet",
    expected: false,
  },
];

describe("runPageCommand and canRunPageCommand", () => {
  it.each(cases)("$name", ({ command: extra, registered = true, scopeActive = true, overlay, options, expected }) => {
    const run = vi.fn();
    registerPageScope({ id: "canvas", label: "Canvas", isActive: () => scopeActive });
    if (registered) registerPageCommands([command("sketch.open", { ...extra, run })]);
    if (overlay) render(<OverlayProbe kind={overlay} />);

    expect(canRunPageCommand("sketch.open", options)).toBe(expected);
    expect(runPageCommand("sketch.open", options)).toBe(expected);
    expect(run).toHaveBeenCalledTimes(expected ? 1 : 0);
  });

  it("runs the command again once the overlay is gone", () => {
    const run = vi.fn();
    registerPageCommands([command("sketch.open", { run })]);
    const { unmount } = render(<OverlayProbe kind="sheet" />);
    expect(runPageCommand("sketch.open")).toBe(false);
    unmount();
    expect(runPageCommand("sketch.open")).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("an open menu", () => {
  const openActions = () => {
    act(() => openMenu([{ text: "Archive", run: () => {} }], { x: 20, y: 30 }, "Actions"));
  };

  it("closes when a command runs from the menu bar, and the command ran", () => {
    const run = vi.fn();
    registerPageCommands([command("sketch.open", { run })]);
    render(<MenuHost />);
    openActions();
    expect(screen.getByRole("menu")).toBeInTheDocument();

    let ran = false;
    act(() => {
      ran = runPageCommand("sketch.open", { fromMenuBar: true });
    });

    expect(ran).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(isMenuOpen()).toBe(false);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes when a command runs from an overlay", () => {
    registerPageCommands([command("sketch.open")]);
    render(<MenuHost />);
    openActions();

    act(() => {
      runPageCommand("sketch.open", { fromOverlay: true });
    });

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("stays open when the command is unknown", () => {
    render(<MenuHost />);
    openActions();

    act(() => {
      runPageCommand("sketch.missing", { fromMenuBar: true });
    });

    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("stays open when the command is held back", () => {
    registerPageCommands([command("sketch.open", { when: () => false })]);
    render(<MenuHost />);
    openActions();

    act(() => {
      runPageCommand("sketch.open", { fromMenuBar: true });
    });

    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("closes when a page key runs a command", () => {
    const run = vi.fn();
    registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", aboveOverlays: true, run })]);
    const removeKeys = installPageKeys();
    try {
      render(<MenuHost />);
      openActions();

      act(() => {
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true, cancelable: true }));
      });

      expect(run).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    } finally {
      removeKeys();
    }
  });
});

describe("a failing command", () => {
  const failure = new Error("The drawer is stuck");

  it("reports a synchronous throw to the handler with the error and the command", () => {
    const handler = vi.fn();
    setPageCommandErrorHandler(handler);
    const failing = command("sketch.open", {
      run: () => {
        throw failure;
      },
    });
    registerPageCommands([failing]);
    runPageCommand("sketch.open");
    expect(handler).toHaveBeenCalledWith(failure, failing);
  });

  it("still returns true from runPageCommand", () => {
    setPageCommandErrorHandler(() => {});
    registerPageCommands([
      command("sketch.open", {
        run: () => {
          throw failure;
        },
      }),
    ]);
    expect(runPageCommand("sketch.open")).toBe(true);
  });

  it("reports a rejected promise to the handler after the microtask", async () => {
    const handler = vi.fn();
    setPageCommandErrorHandler(handler);
    const failing = command("sketch.open", { run: () => Promise.reject(failure) });
    registerPageCommands([failing]);
    runPageCommand("sketch.open");
    expect(handler).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(failure, failing));
  });

  it("is reported to the handler set last", () => {
    const first = vi.fn();
    const second = vi.fn();
    setPageCommandErrorHandler(first);
    setPageCommandErrorHandler(second);
    registerPageCommands([
      command("sketch.open", {
        run: () => {
          throw failure;
        },
      }),
    ]);
    runPageCommand("sketch.open");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  describe("on its key", () => {
    let removeKeys: () => void;

    beforeEach(() => {
      removeKeys = installPageKeys();
    });

    afterEach(() => {
      removeKeys();
    });

    const press = () => {
      const event = new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      return event;
    };

    it("still prevents the key", () => {
      setPageCommandErrorHandler(() => {});
      registerPageCommands([
        command("sketch.open", {
          defaultBinding: "Mod+K",
          run: () => {
            throw failure;
          },
        }),
      ]);
      expect(press().defaultPrevented).toBe(true);
    });

    it("answers a later key press after the failure", () => {
      const handler = vi.fn();
      setPageCommandErrorHandler(handler);
      const run = vi
        .fn()
        .mockImplementationOnce(() => {
          throw failure;
        })
        .mockImplementation(() => {});
      registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
      press();
      const second = press();
      expect(run).toHaveBeenCalledTimes(2);
      expect(second.defaultPrevented).toBe(true);
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });
});
