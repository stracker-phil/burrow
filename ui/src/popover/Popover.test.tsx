import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Modal, openOverlays, Popover, resetOverlays, useOverlay, type DataAttributes } from "../index";

/** Another popover-kind overlay an app might draw: a context menu, a date picker. */
function OtherLayer({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay("popover", ref);
  return (
    <div ref={ref} role="menu" aria-label="Row actions">
      <button type="button" onClick={onDone}>
        Close layer
      </button>
    </div>
  );
}

function Harness({ onClose, focusElsewhereOnClose = false, attributes }: { onClose: () => void; focusElsewhereOnClose?: boolean; attributes?: DataAttributes }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const elsewhere = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [layer, setLayer] = useState(false);
  return (
    <>
      <button ref={anchor} type="button" onClick={() => setOpen((o) => !o)}>
        Columns
      </button>
      <button ref={elsewhere} type="button">
        Elsewhere
      </button>
      {layer && <OtherLayer onDone={() => setLayer(false)} />}
      {open && (
        <Popover
          label="Columns for this view"
          anchor={anchor}
          className="demo"
          style={{ width: 320 }}
          attributes={attributes}
          onClose={() => {
            onClose();
            if (focusElsewhereOnClose) elsewhere.current?.focus();
            setOpen(false);
          }}
        >
          <button type="button">First choice</button>
          <button type="button">Second choice</button>
          <button type="button" onClick={() => setLayer(true)}>
            Open layer
          </button>
          <div data-recording>
            <input aria-label="Shortcut" />
          </div>
        </Popover>
      )}
    </>
  );
}

async function openPopover(options: { focusElsewhereOnClose?: boolean; attributes?: DataAttributes } = {}) {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} {...options} />);
  await userEvent.click(screen.getByRole("button", { name: "Columns" }));
  return onClose;
}

afterEach(() => {
  resetOverlays();
  vi.restoreAllMocks();
});

describe("Popover", () => {
  describe("the panel", () => {
    it("is a dialog named by its label", async () => {
      await openPopover();

      expect(screen.getByRole("dialog", { name: "Columns for this view" })).toBeInTheDocument();
    });

    it("passes className and style on to the panel", async () => {
      await openPopover();

      const panel = screen.getByRole("dialog");
      expect(panel).toHaveClass("demo");
      expect(panel).toHaveStyle({ width: "320px" });
    });

    it("puts the data attributes it is given on the dialog", async () => {
      await openPopover({ attributes: { "data-panel": "columns" } });

      expect(screen.getByRole("dialog")).toHaveAttribute("data-panel", "columns");
    });

    it("registers a popover overlay with the panel as its element while open", async () => {
      await openPopover();

      const panel = screen.getByRole("dialog");
      expect(openOverlays().some((overlay) => overlay.kind === "popover" && overlay.element === panel)).toBe(true);

      await userEvent.keyboard("{Escape}");

      expect(openOverlays()).toEqual([]);
    });
  });

  describe("focus", () => {
    it("moves to the first focusable control in the panel when it opens", async () => {
      await openPopover();

      expect(screen.getByRole("button", { name: "First choice" })).toHaveFocus();
    });

    it("returns to the anchor when it closes", async () => {
      await openPopover();

      await userEvent.keyboard("{Escape}");

      expect(screen.getByRole("button", { name: "Columns" })).toHaveFocus();
    });

    it("stays where the app moved it on purpose when it closes", async () => {
      await openPopover({ focusElsewhereOnClose: true });

      await userEvent.keyboard("{Escape}");

      expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
    });
  });

  describe("Escape", () => {
    it("closes it", async () => {
      const onClose = await openPopover();

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("does nothing while an input method is composing", async () => {
      const onClose = await openPopover();

      fireEvent.keyDown(screen.getByRole("button", { name: "First choice" }), { key: "Escape", isComposing: true });

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("does nothing from inside a shortcut recorder", async () => {
      const onClose = await openPopover();
      await userEvent.click(screen.getByRole("textbox", { name: "Shortcut" }));

      await userEvent.keyboard("{Escape}");

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });

  describe("a press", () => {
    it("outside closes it", async () => {
      const onClose = await openPopover();

      fireEvent.mouseDown(screen.getByRole("button", { name: "Elsewhere" }));

      expect(onClose).toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("inside leaves it open", async () => {
      const onClose = await openPopover();

      fireEvent.mouseDown(screen.getByRole("button", { name: "Second choice" }));

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("on the anchor is left to the anchor's own toggle", async () => {
      const onClose = await openPopover();

      fireEvent.mouseDown(screen.getByRole("button", { name: "Columns" }));

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
  });

  describe("while another popover-kind overlay is open above it", () => {
    async function openLayerAbove() {
      const onClose = await openPopover();
      await userEvent.click(screen.getByRole("button", { name: "Open layer" }));
      expect(screen.getByRole("menu", { name: "Row actions" })).toBeInTheDocument();
      return onClose;
    }

    it("does not close on Escape", async () => {
      const onClose = await openLayerAbove();

      await userEvent.keyboard("{Escape}");

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("does not close on a press outside", async () => {
      const onClose = await openLayerAbove();

      fireEvent.mouseDown(screen.getByRole("button", { name: "Elsewhere" }));

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("closes on Escape again once the other overlay is gone", async () => {
      const onClose = await openLayerAbove();
      await userEvent.click(screen.getByRole("button", { name: "Close layer" }));

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});

describe("Popover opening on a link", () => {
  function LinkHarness() {
    const anchor = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    return (
      <>
        <button ref={anchor} type="button" onClick={() => setOpen(true)}>
          Help
        </button>
        {open && (
          <Popover label="Help topics" anchor={anchor} onClose={() => setOpen(false)}>
            <a href="https://example.com/guide">Read the guide</a>
            <button type="button">Contact support</button>
          </Popover>
        )}
      </>
    );
  }

  it("moves the focus to the link when it is the first focusable control", async () => {
    render(<LinkHarness />);

    await userEvent.click(screen.getByRole("button", { name: "Help" }));

    expect(screen.getByRole("link", { name: "Read the guide" })).toHaveFocus();
  });
});

describe("Popover leaving", () => {
  function Leaving({ leaving, onClose, open = true, children }: { leaving: boolean; onClose: () => void; open?: boolean; children?: ReactNode }) {
    const anchor = useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={anchor} type="button">
          Columns
        </button>
        <button type="button">Elsewhere</button>
        {children}
        {open && (
          <Popover label="Columns for this view" anchor={anchor} leaving={leaving} onClose={onClose}>
            <button type="button">First choice</button>
          </Popover>
        )}
      </>
    );
  }

  const panel = () => screen.getByRole("dialog", { name: "Columns for this view", hidden: true });

  it("is not marked while it is open", () => {
    render(<Leaving leaving={false} onClose={() => {}} />);

    expect(panel()).not.toHaveAttribute("data-leaving");
    expect(panel()).not.toHaveAttribute("inert");
  });

  it("marks the panel as leaving and inert", () => {
    const { rerender } = render(<Leaving leaving={false} onClose={() => {}} />);

    rerender(<Leaving leaving onClose={() => {}} />);

    expect(panel()).toHaveAttribute("data-leaving");
    expect(panel()).toHaveAttribute("inert");
  });

  it("does not close on Escape", async () => {
    const onClose = vi.fn();
    const { rerender } = render(<Leaving leaving={false} onClose={onClose} />);
    rerender(<Leaving leaving onClose={onClose} />);

    await userEvent.keyboard("{Escape}");

    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not close on a press outside", () => {
    const onClose = vi.fn();
    const { rerender } = render(<Leaving leaving={false} onClose={onClose} />);
    rerender(<Leaving leaving onClose={onClose} />);

    fireEvent.mouseDown(screen.getByRole("button", { name: "Elsewhere" }));

    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Escape again when it stops leaving", async () => {
    const onClose = vi.fn();
    const { rerender } = render(<Leaving leaving onClose={onClose} />);
    rerender(<Leaving leaving={false} onClose={onClose} />);

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalled();
  });

  it("returns the focus to the anchor as soon as it starts leaving", () => {
    const { rerender } = render(<Leaving leaving={false} onClose={() => {}} open={false} />);
    screen.getByRole("button", { name: "Columns" }).focus();
    rerender(<Leaving leaving={false} onClose={() => {}} />);
    expect(screen.getByRole("button", { name: "First choice" })).toHaveFocus();

    rerender(<Leaving leaving onClose={() => {}} />);

    expect(screen.getByRole("button", { name: "Columns" })).toHaveFocus();
  });

  it("lets the sheet under it answer Escape", async () => {
    const onCloseSheet = vi.fn();
    const onClose = vi.fn();
    const below = (
      <Modal label="Settings" onClose={onCloseSheet}>
        <p>Underneath</p>
      </Modal>
    );
    const { rerender } = render(<Leaving leaving={false} onClose={onClose}>{below}</Leaving>);
    rerender(<Leaving leaving onClose={onClose}>{below}</Leaving>);

    await userEvent.keyboard("{Escape}");

    expect(onCloseSheet).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Popover without an anchor", () => {
  function PointHarness({ onClose, at }: { onClose: () => void; at?: { left: number; top: number } }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Day 14
        </button>
        <button type="button">Elsewhere</button>
        {open && (
          <Popover
            label="Events on day 14"
            at={at}
            onClose={() => {
              onClose();
              setOpen(false);
            }}
          >
            <button type="button">Add event</button>
          </Popover>
        )}
      </>
    );
  }

  async function openAt(at?: { left: number; top: number }) {
    const onClose = vi.fn();
    render(<PointHarness onClose={onClose} at={at} />);
    await userEvent.click(screen.getByRole("button", { name: "Day 14" }));
    return onClose;
  }

  it("returns the focus to what had it before it opened when it closes", async () => {
    await openAt();
    expect(screen.getByRole("button", { name: "Add event" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "Day 14" })).toHaveFocus();
  });

  it("closes on a press outside", async () => {
    const onClose = await openAt();

    fireEvent.mouseDown(screen.getByRole("button", { name: "Elsewhere" }));

    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  describe("opened at a point", () => {
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(200);
    });

    it("is marked as placed at a point", async () => {
      await openAt({ left: 100, top: 120 });

      expect(screen.getByRole("dialog", { name: "Events on day 14" })).toHaveClass("popover--at");
    });

    it("is not marked as placed at a point without one", async () => {
      await openAt();

      expect(screen.getByRole("dialog", { name: "Events on day 14" })).not.toHaveClass("popover--at");
    });

    it("opens at the point when it fits in the window", async () => {
      await openAt({ left: 100, top: 120 });

      const panel = screen.getByRole("dialog");
      expect(panel.style.left).toBe("100px");
      expect(panel.style.top).toBe("120px");
    });

    it("keeps 8px from the left and top edges", async () => {
      await openAt({ left: 2, top: -30 });

      const panel = screen.getByRole("dialog");
      expect(panel.style.left).toBe("8px");
      expect(panel.style.top).toBe("8px");
    });

    it("keeps 8px from the right and bottom edges", async () => {
      await openAt({ left: window.innerWidth + 500, top: window.innerHeight + 500 });

      const panel = screen.getByRole("dialog");
      expect(panel.style.left).toBe(`${window.innerWidth - 300 - 8}px`);
      expect(panel.style.top).toBe(`${window.innerHeight - 200 - 8}px`);
    });
  });
});

describe("Popover opened at a point near the bottom of the window", () => {
  const PANEL_HEIGHT = 200;
  const originalHeight = window.innerHeight;

  function DayHarness({ at, withAnchor }: { at: { left: number; top: number }; withAnchor: boolean }) {
    const anchor = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    return (
      <>
        <button ref={anchor} type="button" onClick={() => setOpen(true)}>
          Day 14
        </button>
        {open && (
          <Popover label="Events on day 14" anchor={withAnchor ? anchor : undefined} at={at} onClose={() => setOpen(false)}>
            <button type="button">Add event</button>
          </Popover>
        )}
      </>
    );
  }

  async function openAt(at: { left: number; top: number }, options: { anchorTop?: number; windowHeight?: number; panelHeight?: number } = {}) {
    window.innerHeight = options.windowHeight ?? 700;
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(options.panelHeight ?? PANEL_HEIGHT);
    const anchorTop = options.anchorTop;
    if (anchorTop !== undefined) {
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const top = this.textContent === "Day 14" ? anchorTop : 0;
        return { top, bottom: top + 30, left: 0, right: 100, width: 100, height: 30, x: 0, y: top, toJSON: () => ({}) };
      });
    }
    render(<DayHarness at={at} withAnchor={anchorTop !== undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Day 14" }));
    return screen.getByRole("dialog", { name: "Events on day 14" });
  }

  afterEach(() => {
    window.innerHeight = originalHeight;
  });

  it("opens 3px above the anchor when it does not fit below the point", async () => {
    const panel = await openAt({ left: 100, top: 600 }, { anchorTop: 560 });

    expect(panel.style.top).toBe(`${560 - PANEL_HEIGHT - 3}px`);
  });

  it("opens above the point when it does not fit below and there is no anchor", async () => {
    const panel = await openAt({ left: 100, top: 600 });

    expect(panel.style.top).toBe(`${600 - PANEL_HEIGHT - 3}px`);
  });

  it("stays at the point when it fits below, whatever the anchor's place", async () => {
    const panel = await openAt({ left: 100, top: 120 }, { anchorTop: 90 });

    expect(panel.style.top).toBe("120px");
  });

  it("is clamped into the window when it fits neither below nor above", async () => {
    const panel = await openAt({ left: 100, top: 150 }, { anchorTop: 100, windowHeight: 300 });

    expect(panel.style.top).toBe(`${300 - PANEL_HEIGHT - 8}px`);
  });

  describe("when its content grows after it opened", () => {
    let resizeCallback: ResizeObserverCallback | undefined;
    /** The observers that watch an element and were not disconnected. */
    const watching = new Set<object>();

    beforeEach(() => {
      resizeCallback = undefined;
      watching.clear();
      class CapturingObserver {
        constructor(callback: ResizeObserverCallback) {
          resizeCallback = callback;
        }
        observe() {
          watching.add(this);
        }
        unobserve() {}
        disconnect() {
          watching.delete(this);
        }
      }
      vi.stubGlobal("ResizeObserver", CapturingObserver);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    function grow(height: number) {
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(height);
      act(() => resizeCallback?.([], {} as ResizeObserver));
    }

    it("moves to open above the point once it no longer fits below", async () => {
      const panel = await openAt({ left: 100, top: 600 }, { panelHeight: 50 });
      expect(panel.style.top).toBe("600px");

      grow(PANEL_HEIGHT);

      expect(panel.style.top).toBe(`${600 - PANEL_HEIGHT - 3}px`);
    });

    it("stays inside the window when it grows taller than fits above or below", async () => {
      const panel = await openAt({ left: 100, top: 600 }, { panelHeight: 50 });

      grow(650);

      expect(panel.style.top).toBe(`${700 - 650 - 8}px`);
    });

    it("stops watching its size once it closes", async () => {
      await openAt({ left: 100, top: 600 });
      expect(watching.size).toBe(1);

      await userEvent.keyboard("{Escape}");

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(watching.size).toBe(0);
    });
  });
});

describe("Popover placement", () => {
  const WINDOW_EDGE = { left: 0, right: window.innerWidth };

  /** Lays the popover's box out at `box` (`width` is its width before the opening animation scales it) and the
   *  boundary element at `area`. Everything else is zero-sized. */
  function layout(box: { left: number; right: number; width: number }, area = { left: 0, right: 1000 }) {
    const rect = (left: number, right: number) => ({ left, right, top: 0, bottom: 40, width: right - left, height: 40, x: left, y: 0, toJSON: () => ({}) });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("role") === "dialog") return rect(box.left, box.right);
      if (this.hasAttribute("data-area")) return rect(area.left, area.right);
      return rect(0, 0);
    });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(box.width);
  }

  function renderPopover(boundary?: string, insideArea = true) {
    const popover = (
      <Popover label="Columns for this view" anchor={{ current: null }} boundary={boundary} onClose={vi.fn()}>
        <button type="button">First choice</button>
      </Popover>
    );
    render(insideArea ? <div data-area>{popover}</div> : popover);
    return screen.getByRole("dialog", { name: "Columns for this view" });
  }

  it("keeps its own placement while it fits inside the boundary", () => {
    layout({ left: 100, right: 400, width: 300 });

    const panel = renderPopover("[data-area]");

    expect(panel.style.left).toBe("");
    expect(panel.style.right).toBe("");
  });

  it.each([
    ["past the right edge", { left: 800, right: 1100, width: 300 }, { left: "auto", right: "0px", origin: "top right" }],
    ["past the left edge", { left: -50, right: 250, width: 300 }, { left: "0px", right: "auto", origin: "top left" }],
    ["within the edge margin of the right side", { left: 700, right: 995, width: 295 }, { left: "auto", right: "0px", origin: "top right" }],
    ["past the right edge only at full size, while the opening animation still shrinks it", { left: 810, right: 1000, width: 300 }, { left: "auto", right: "0px", origin: "top right" }],
  ])("opens toward the other side of its button when it reaches %s of the boundary", (_case, box, expected) => {
    layout(box);

    const panel = renderPopover("[data-area]");

    expect(panel.style.left).toBe(expected.left);
    expect(panel.style.right).toBe(expected.right);
    expect(panel.style.transformOrigin).toBe(expected.origin);
  });

  it("measures against the boundary element, not the window, when it is narrower", () => {
    layout({ left: 500, right: 700, width: 200 }, { left: 200, right: 600 });

    const panel = renderPopover("[data-area]");

    expect(panel.style.right).toBe("0px");
    expect(panel.style.left).toBe("auto");
  });

  it("measures against the window when no boundary is given", () => {
    layout({ left: WINDOW_EDGE.right - 100, right: WINDOW_EDGE.right + 200, width: 300 }, { left: 0, right: WINDOW_EDGE.right * 4 });

    const panel = renderPopover(undefined);

    expect(panel.style.right).toBe("0px");
    expect(panel.style.left).toBe("auto");
  });

  it("measures against the window when the boundary selector matches no ancestor", () => {
    layout({ left: WINDOW_EDGE.right - 100, right: WINDOW_EDGE.right + 200, width: 300 });

    const panel = renderPopover("[data-missing]", false);

    expect(panel.style.right).toBe("0px");
    expect(panel.style.left).toBe("auto");
  });
});

describe("Popover under a button near the window's edges", () => {
  const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON: () => ({}) });

  /** The button's wrapper at `wrapperTop` (24px high), the popover 300 by `height`; the window 1024 by 768. */
  function layout(wrapperTop: number, height: number, popoverLeft = 100) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("role") === "dialog") return rect(popoverLeft, wrapperTop + 27, 300, height);
      if (this.hasAttribute("data-wrapper")) return rect(80, wrapperTop, 120, 24);
      return rect(0, 0, 0, 0);
    });
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(height);
    Object.assign(window, { innerWidth: 1024, innerHeight: 768 });
  }

  afterEach(() => void Object.assign(window, { innerWidth: 1024, innerHeight: 768 }));

  function renderPopover() {
    render(
      <span data-wrapper>
        <Popover label="Pick a date" anchor={{ current: null }} onClose={vi.fn()}>
          <button type="button">Today</button>
        </Popover>
      </span>,
    );
    return screen.getByRole("dialog", { name: "Pick a date" });
  }

  it("opens below its button where it fits", () => {
    layout(100, 240);

    const panel = renderPopover();

    expect(panel.style.bottom).toBe("");
  });

  it("opens above its button where it does not fit below", () => {
    layout(600, 240);

    const panel = renderPopover();

    expect(panel.style.top).toBe("auto");
    expect(panel.style.bottom).toBe("calc(100% + calc(3 * var(--px)))");
    expect(panel.style.transformOrigin).toBe("bottom center");
  });

  it("is placed again when the window is resized", () => {
    layout(100, 240);
    const panel = renderPopover();

    act(() => {
      Object.assign(window, { innerHeight: 300 });
      window.dispatchEvent(new Event("resize"));
    });

    expect(panel.style.bottom).toBe("calc(100% + calc(3 * var(--px)))");
  });

  it("goes back to its own side once the window is wide enough again", () => {
    layout(100, 240, 800);
    const panel = renderPopover();
    expect(panel.style.right).toBe("0px");

    layout(100, 240, 100);
    act(() => void window.dispatchEvent(new Event("resize")));

    expect(panel.style.right).toBe("");
    expect(panel.style.left).toBe("");
  });
});
