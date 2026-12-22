import { act, render, renderHook, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onShown, undoToast, shownToasts, unlisten, useElementSize, useListen, useNow, useWindowSize, type Subscription } from "../index";

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(document, "visibilityState");
});

describe("useNow", () => {
  it("renews the time every tick while the window shows", () => {
    vi.useFakeTimers({ now: new Date("2026-03-04T09:00:00Z") });
    const { result } = renderHook(() => useNow(1000));
    const start = result.current;

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(result.current - start).toBe(3000);
  });

  it("stands still while not live", () => {
    vi.useFakeTimers({ now: new Date("2026-03-04T09:00:00Z") });
    const { result } = renderHook(() => useNow(1000, false));
    const start = result.current;

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(result.current).toBe(start);
  });

  it("stands still while hidden and catches up when the window shows", () => {
    vi.useFakeTimers({ now: new Date("2026-03-04T09:00:00Z") });
    const { result } = renderHook(() => useNow(1000));
    const start = result.current;
    setVisibility("hidden");

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe(start);

    setVisibility("visible");
    expect(result.current - start).toBe(60_000);
  });
});

describe("useElementSize", () => {
  const observers: { callback: ResizeObserverCallback }[] = [];
  class FakeResizeObserver {
    constructor(public callback: ResizeObserverCallback) {
      observers.push(this);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  function setBox(element: HTMLElement, width: number, height: number) {
    Object.defineProperty(element, "offsetWidth", { configurable: true, value: width });
    Object.defineProperty(element, "offsetHeight", { configurable: true, value: height });
  }

  function Box() {
    const ref = useRef<HTMLDivElement>(null);
    const size = useElementSize(ref);
    return (
      <div ref={ref} data-testid="box">
        {size ? `${size.width}x${size.height}` : "unmeasured"}
      </div>
    );
  }

  const resize = () => act(() => observers.forEach((o) => o.callback([], o as unknown as ResizeObserver)));

  it("follows the element's size and keeps the last one while it is hidden", () => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    render(<Box />);
    const box = screen.getByTestId("box");
    expect(box).toHaveTextContent("unmeasured");

    setBox(box, 320, 200);
    resize();
    expect(box).toHaveTextContent("320x200");

    setBox(box, 0, 0);
    resize();
    expect(box).toHaveTextContent("320x200");
    vi.unstubAllGlobals();
  });
});

describe("useWindowSize", () => {
  it("follows the window's inner size", () => {
    const { result } = renderHook(() => useWindowSize());
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 900 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 600 });

    act(() => {
      window.dispatchEvent(new Event("resize"));
    });

    expect(result.current).toEqual({ width: 900, height: 600 });
  });
});

describe("onShown", () => {
  it("calls back each time the window shows again, until stopped", () => {
    const shown = vi.fn();
    const stop = onShown(shown);

    setVisibility("hidden");
    setVisibility("visible");
    expect(shown).toHaveBeenCalledTimes(1);

    stop();
    setVisibility("hidden");
    setVisibility("visible");
    expect(shown).toHaveBeenCalledTimes(1);
  });
});

function eventSource() {
  let handler: ((payload: string) => void) | null = null;
  let finishSetup: () => void = () => {};
  const subscribe = (h: (payload: string) => void): Subscription =>
    new Promise((resolve) => {
      handler = h;
      finishSetup = () =>
        resolve(() => {
          handler = null;
        });
    });
  return {
    subscribe,
    emit: (payload: string) => act(() => handler?.(payload)),
    finishSetup: async () => {
      await act(async () => finishSetup());
    },
    listening: () => handler !== null,
  };
}

describe("useListen", () => {
  it("hands each event to the latest handler", async () => {
    const source = eventSource();
    function Listener() {
      const [last, setLast] = useState("nothing yet");
      const [prefix, setPrefix] = useState("first");
      useListen(source.subscribe, (payload: string) => setLast(`${prefix}: ${payload}`));
      return (
        <button onClick={() => setPrefix("second")}>
          {last}
        </button>
      );
    }
    render(<Listener />);
    await source.finishSetup();

    source.emit("seed list changed");
    expect(screen.getByRole("button")).toHaveTextContent("first: seed list changed");

    act(() => screen.getByRole("button").click());
    source.emit("beds changed");
    expect(screen.getByRole("button")).toHaveTextContent("second: beds changed");
  });

  it("ends a subscription that was still being set up when the part went away", async () => {
    const source = eventSource();
    function Listener() {
      useListen(source.subscribe, () => {});
      return null;
    }
    const { unmount } = render(<Listener />);
    unmount();

    await source.finishSetup();

    expect(source.listening()).toBe(false);
  });

  it("ignores a subscription that fails to start", async () => {
    function Listener() {
      useListen(() => Promise.reject(new Error("no event system")), () => {});
      return <p>still here</p>;
    }
    const { unmount } = render(<Listener />);
    await act(async () => {});
    expect(screen.getByText("still here")).toBeInTheDocument();
    expect(() => unmount()).not.toThrow();
  });
});

describe("unlisten", () => {
  it("ends a subscription once it is set up", async () => {
    const stop = vi.fn();
    unlisten(Promise.resolve(stop));
    await vi.waitFor(() => expect(stop).toHaveBeenCalled());
  });

  it("ignores one that failed", async () => {
    unlisten(Promise.reject(new Error("never started")));
    await act(async () => {});
  });
});

describe("undoToast", () => {
  it("shows a success toast whose button undoes", () => {
    const undo = vi.fn();
    undoToast("Deleted “Tomato soup”", undo);

    const [shown] = shownToasts();
    expect(shown.kind).toBe("success");
    expect(shown.message).toBe("Deleted “Tomato soup”");
    expect(shown.action?.label).toBe("Undo");
    shown.action?.run();
    expect(undo).toHaveBeenCalled();
  });

  it("names the button in the app's words", () => {
    undoToast("Rezept gelöscht", () => {}, "Widerrufen");
    expect(shownToasts()[0].action?.label).toBe("Widerrufen");
  });
});
