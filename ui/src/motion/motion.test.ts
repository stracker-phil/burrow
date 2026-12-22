import { act, renderHook } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { motionMs, useFlash, useGlide, useHeightGlide, useListGlide, usePresence, usePresentValue } from "../index";

type Token = "--motion-fast" | "--motion-base" | "--motion-slow" | "--motion-highlight";

const TOKENS: Token[] = ["--motion-fast", "--motion-base", "--motion-slow", "--motion-highlight"];

function setToken(token: Token, value: string) {
  document.documentElement.style.setProperty(token, value);
}

function stubAnimate() {
  const animate = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "animate", { value: animate, configurable: true, writable: true });
  return animate;
}

afterEach(() => {
  for (const token of TOKENS) document.documentElement.style.removeProperty(token);
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  vi.useRealTimers();
});

describe("motionMs", () => {
  it.each([
    ["150ms", 150],
    ["0.2s", 200],
    [" 300ms ", 300],
    ["1s", 1000],
    ["0ms", 0],
    ["", 0],
    ["fast", 0],
  ])("reads %j as %d ms", (value, expected) => {
    setToken("--motion-base", value);

    expect(motionMs("--motion-base")).toBe(expected);
  });

  it("reads the highlight token", () => {
    setToken("--motion-highlight", "300ms");

    expect(motionMs("--motion-highlight")).toBe(300);
  });

  it("is 0 for a token the stylesheet does not define", () => {
    expect(motionMs("--motion-slow")).toBe(0);
  });
});

describe("usePresence", () => {
  const render = (shown: boolean, token?: Token) =>
    renderHook(({ shown }) => usePresence(shown, token), { initialProps: { shown } });

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setToken("--motion-base", "150ms");
  });

  it("is mounted and open while shown", () => {
    expect(render(true).result.current).toEqual({ mounted: true, state: "open" });
  });

  it("is not mounted when it starts hidden", () => {
    expect(render(false).result.current.mounted).toBe(false);
  });

  it("stays mounted as leaving until the token's time has passed", async () => {
    const { result, rerender } = render(true);

    rerender({ shown: false });

    expect(result.current).toEqual({ mounted: true, state: "leaving" });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(result.current.mounted).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(result.current.mounted).toBe(false);
  });

  it("waits for the given token instead of the base one", async () => {
    setToken("--motion-slow", "400ms");
    const { result, rerender } = render(true, "--motion-slow");

    rerender({ shown: false });

    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(result.current.mounted).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(250));
    expect(result.current.mounted).toBe(false);
  });

  it("returns to open and stays mounted when shown again during the exit", async () => {
    const { result, rerender } = render(true);
    rerender({ shown: false });
    await act(() => vi.advanceTimersByTimeAsync(100));

    rerender({ shown: true });
    expect(result.current).toEqual({ mounted: true, state: "open" });
    await act(() => vi.advanceTimersByTimeAsync(500));

    expect(result.current).toEqual({ mounted: true, state: "open" });
  });

  it("unmounts at once when the motion time is 0", () => {
    setToken("--motion-base", "0ms");
    const { result, rerender } = render(true);

    rerender({ shown: false });

    expect(result.current.mounted).toBe(false);
  });
});

describe("usePresentValue", () => {
  type Question = { title: string } | null | undefined;

  const render = (value: Question, token?: Token) =>
    renderHook(({ value }: { value: Question }) => usePresentValue(value, token), { initialProps: { value } });

  const ideas = { title: "Delete Ideas?" };
  const plans = { title: "Delete Plans?" };

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setToken("--motion-base", "150ms");
  });

  it("returns the value, not leaving, while one is set", () => {
    expect(render(ideas).result.current).toEqual({ value: ideas, leaving: false });
  });

  it("takes a value made anew on every render", () => {
    const { result } = renderHook(() => usePresentValue({ title: "Delete Ideas?" }, "--motion-base"));

    expect(result.current).toEqual({ value: { title: "Delete Ideas?" }, leaving: false });
  });

  it.each([[null], [undefined]])("returns null when it starts with %s", (empty) => {
    expect(render(empty).result.current).toEqual({ value: null, leaving: false });
  });

  it.each([[null], [undefined]])("keeps the last value as leaving for the token's time after it turns %s, then gives null", async (empty) => {
    const { result, rerender } = render(ideas);

    rerender({ value: empty });

    expect(result.current).toEqual({ value: ideas, leaving: true });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(result.current).toEqual({ value: ideas, leaving: true });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(result.current).toEqual({ value: null, leaving: false });
  });

  it("waits for the given token instead of the base one", async () => {
    setToken("--motion-slow", "400ms");
    const { result, rerender } = render(ideas, "--motion-slow");

    rerender({ value: null });

    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(result.current.value).toBe(ideas);
    await act(() => vi.advanceTimersByTimeAsync(250));
    expect(result.current.value).toBeNull();
  });

  it("shows a new value during the exit, not leaving", async () => {
    const { result, rerender } = render(ideas);
    rerender({ value: null });
    await act(() => vi.advanceTimersByTimeAsync(100));

    rerender({ value: plans });

    expect(result.current).toEqual({ value: plans, leaving: false });
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(result.current).toEqual({ value: plans, leaving: false });
  });

  it("shows a replacing value at once while one is set", () => {
    const { result, rerender } = render(ideas);

    rerender({ value: plans });

    expect(result.current).toEqual({ value: plans, leaving: false });
  });

  it("gives null at once when the motion time is 0", () => {
    setToken("--motion-base", "0ms");
    const { result, rerender } = render(ideas);

    rerender({ value: null });

    expect(result.current).toEqual({ value: null, leaving: false });
  });

  it("gives null at once when no stylesheet sets the token", () => {
    document.documentElement.style.removeProperty("--motion-base");
    const { result, rerender } = render(ideas);

    rerender({ value: null });

    expect(result.current).toEqual({ value: null, leaving: false });
  });
});

describe("useFlash", () => {
  const render = (value: string) => renderHook(({ value }) => useFlash(value), { initialProps: { value } });
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  it("does not flash on mount", () => {
    const { result } = render("2026-10-28T10:00:00.000Z");
    advance(2000);

    expect(result.current).toBe(false);
  });

  it("does not flash when it re-renders with the same value", () => {
    const { result, rerender } = render("2026-10-28T10:00:00.000Z");

    rerender({ value: "2026-10-28T10:00:00.000Z" });

    expect(result.current).toBe(false);
  });

  it("flashes when the value changes and stops after 1200 ms", () => {
    const { result, rerender } = render("2026-10-28T10:00:00.000Z");

    rerender({ value: "2026-10-28T11:00:00.000Z" });

    expect(result.current).toBe(true);
    advance(1100);
    expect(result.current).toBe(true);
    advance(150);
    expect(result.current).toBe(false);
  });

  it("flashes for as long as the document's --motion-highlight says", () => {
    setToken("--motion-highlight", "300ms");
    const { result, rerender } = render("2026-10-28T10:00:00.000Z");

    rerender({ value: "2026-10-28T11:00:00.000Z" });

    advance(250);
    expect(result.current).toBe(true);
    advance(60);
    expect(result.current).toBe(false);
  });

  it("flashes for 1200 ms when no stylesheet sets --motion-highlight", () => {
    const { result, rerender } = render("2026-10-28T10:00:00.000Z");

    rerender({ value: "2026-10-28T11:00:00.000Z" });

    advance(1150);
    expect(result.current).toBe(true);
    advance(100);
    expect(result.current).toBe(false);
  });

  it("keeps flashing when the value changes again and ends 1200 ms after the latest change", () => {
    const { result, rerender } = render("2026-10-28T10:00:00.000Z");
    rerender({ value: "2026-10-28T11:00:00.000Z" });
    advance(800);

    rerender({ value: "2026-10-28T12:00:00.000Z" });

    advance(1100);
    expect(result.current).toBe(true);
    advance(150);
    expect(result.current).toBe(false);
  });
});

describe("useGlide", () => {
  let animate: ReturnType<typeof stubAnimate>;
  let lefts: Record<string, number>;
  let row: HTMLElement;
  let width: number;

  function child(id: string) {
    const element = document.createElement("span");
    Object.defineProperty(element, "offsetLeft", { get: () => lefts[id] });
    return element;
  }

  const renderRow = (scope: string) =>
    renderHook(({ scope }) => useGlide({ current: row }, scope), { initialProps: { scope } });

  beforeEach(() => {
    animate = stubAnimate();
    lefts = { a: 0, b: 50 };
    width = 300;
    row = document.createElement("div");
    Object.defineProperty(row, "clientWidth", { get: () => width });
    row.append(child("a"), child("b"));
    setToken("--motion-slow", "200ms");
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"] });
  });

  it("glides a child that moved while the scope stays the same", () => {
    const { rerender } = renderRow("view-1");
    lefts.b = 80;

    rerender({ scope: "view-1" });

    expect(animate).toHaveBeenCalledWith([{ transform: "translateX(-30px)" }, { transform: "none" }], expect.objectContaining({ duration: 200 }));
    expect(row).not.toHaveAttribute("data-motion-off");
  });

  it("does not animate children that stayed in place", () => {
    const { rerender } = renderRow("view-1");

    rerender({ scope: "view-1" });

    expect(animate).not.toHaveBeenCalled();
  });

  it("fades in a child that is new while the scope stays the same", () => {
    const { rerender } = renderRow("view-1");
    lefts.c = 100;
    row.append(child("c"));

    rerender({ scope: "view-1" });

    expect(animate).toHaveBeenCalledWith(
      [{ opacity: 0, transform: "scale(0.92)" }, { opacity: 1, transform: "none" }],
      expect.objectContaining({ duration: 200 }),
    );
  });

  it("neither glides nor fades children when the scope changes, and turns the row's transitions off", () => {
    const { rerender } = renderRow("view-1");
    lefts.b = 80;
    lefts.c = 100;
    row.append(child("c"));

    rerender({ scope: "view-2" });

    expect(animate).not.toHaveBeenCalled();
    expect(row).toHaveAttribute("data-motion-off");
  });

  it("turns the row's transitions back on two frames after the scope changed", () => {
    const { rerender } = renderRow("view-1");
    rerender({ scope: "view-2" });

    expect(row).toHaveAttribute("data-motion-off");
    vi.advanceTimersByTime(16);
    expect(row).toHaveAttribute("data-motion-off");
    vi.advanceTimersByTime(16);

    expect(row).not.toHaveAttribute("data-motion-off");
  });

  it("glides again on the render after a scope change", () => {
    const { rerender } = renderRow("view-1");
    rerender({ scope: "view-2" });
    lefts.b = 80;

    rerender({ scope: "view-2" });

    expect(animate).toHaveBeenCalledWith([{ transform: "translateX(-30px)" }, { transform: "none" }], expect.anything());
  });

  it("moves children at once when the row's width changed", () => {
    const { rerender } = renderRow("view-1");
    width = 400;
    lefts.b = 80;

    rerender({ scope: "view-1" });

    expect(animate).not.toHaveBeenCalled();
  });

  it("moves children at once when the motion time is 0", () => {
    setToken("--motion-slow", "0ms");
    const { rerender } = renderRow("view-1");
    lefts.b = 80;

    rerender({ scope: "view-1" });

    expect(animate).not.toHaveBeenCalled();
  });
});

describe("useHeightGlide", () => {
  let animate: ReturnType<typeof stubAnimate>;
  let heights: Record<string, number>;
  let row: HTMLElement;
  let cancelled: string[];

  function child(id: string) {
    const element = document.createElement("div");
    element.getBoundingClientRect = () => ({ height: heights[id] }) as DOMRect;
    element.getAnimations = () => [{ cancel: () => void cancelled.push(`${id}: a flash`) } as Animation];
    return element;
  }

  // The page changes in the commit, after the render that reads the old heights.
  const renderRow = (state: string, tall = false) =>
    renderHook(
      ({ state, tall }) => {
        useLayoutEffect(() => {
          heights.a = tall ? 300 : 100;
        });
        useHeightGlide({ current: row }, state);
      },
      { initialProps: { state, tall } },
    );

  beforeEach(() => {
    animate = stubAnimate();
    heights = { a: 100, b: 100 };
    cancelled = [];
    row = document.createElement("div");
    row.append(child("a"), child("b"));
  });

  it("glides a child from its old to its new height when the state changes", () => {
    setToken("--motion-slow", "200ms");
    const { rerender } = renderRow("idle");

    rerender({ state: "dragging", tall: true });

    expect(animate).toHaveBeenCalledWith([{ height: "100px" }, { height: "300px" }], expect.objectContaining({ duration: 200 }));
  });

  it("leaves a child whose height did not change alone", () => {
    setToken("--motion-slow", "200ms");
    const { rerender } = renderRow("idle");

    rerender({ state: "dragging", tall: true });

    expect(animate.mock.calls.map(([frames]) => frames)).toEqual([[{ height: "100px" }, { height: "300px" }]]);
  });

  it("cancels its glide that is still running before it starts the next", () => {
    setToken("--motion-slow", "200ms");
    animate.mockImplementation(() => ({ cancel: () => void cancelled.push("a glide") }) as Animation);
    const { rerender } = renderRow("idle");
    rerender({ state: "dragging", tall: true });

    rerender({ state: "idle", tall: false });

    expect(cancelled).toContain("a glide");
  });

  it("leaves other animations of a child running", () => {
    setToken("--motion-slow", "200ms");
    const { rerender } = renderRow("idle");

    rerender({ state: "dragging", tall: true });

    expect(cancelled).toEqual([]);
  });

  it("does not animate while the state stays the same", () => {
    setToken("--motion-slow", "200ms");
    const { rerender } = renderRow("idle");

    rerender({ state: "idle", tall: true });

    expect(animate).not.toHaveBeenCalled();
  });

  it("neither animates nor throws when the motion time is 0", () => {
    const { rerender } = renderRow("idle");

    expect(() => rerender({ state: "dragging", tall: true })).not.toThrow();

    expect(animate).not.toHaveBeenCalled();
  });
});

describe("useListGlide", () => {
  interface Box {
    top: number;
    height: number;
  }

  let boxes: Record<string, Box>;
  let animations: Record<string, ReturnType<typeof vi.fn>>;
  let glides: Record<string, { playState: string; cancel: ReturnType<typeof vi.fn> }>;
  let shifts: Record<string, number>;
  let list: HTMLElement;
  let listBox: Box;

  const rect = ({ top, height }: Box) => ({ top, bottom: top + height, height }) as DOMRect;

  function addRow(key: string) {
    const element = document.createElement("div");
    element.dataset.glide = key;
    element.getBoundingClientRect = () => rect({ ...boxes[key], top: boxes[key].top + (shifts[key] ?? 0) });
    glides[key] = { playState: "running", cancel: vi.fn() };
    animations[key] = vi.fn(() => glides[key]);
    element.animate = animations[key] as unknown as HTMLElement["animate"];
    list.append(element);
  }

  /** The row shows `shift` px off its layout place, as a running glide moves it. */
  function showShifted(key: string, shift: number, transform: string) {
    shifts[key] = shift;
    list.querySelector<HTMLElement>(`[data-glide="${key}"]`)!.style.setProperty("transform", transform);
  }

  const matrix = (ty: number) => `matrix(1, 0, 0, 1, 0, ${ty})`;
  const matrix3d = (ty: number) => `matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, ${ty}, 0, 1)`;

  const animated = () => Object.keys(animations).filter((key) => animations[key].mock.calls.length > 0);

  const renderList = (options?: Parameters<typeof useListGlide>[1]) => renderHook(() => useListGlide({ current: list }, options));

  beforeEach(() => {
    boxes = { a: { top: 0, height: 40 }, b: { top: 40, height: 40 } };
    animations = {};
    glides = {};
    shifts = {};
    listBox = { top: 0, height: 400 };
    list = document.createElement("div");
    list.getBoundingClientRect = () => rect(listBox);
    addRow("a");
    addRow("b");
    setToken("--motion-slow", "200ms");
  });

  describe("while a glide is running", () => {
    it.each([
      ["matrix", matrix],
      ["matrix3d", matrix3d],
    ])("starts no new glide for a row whose layout did not change (%s transform)", (_, transform) => {
      const { rerender } = renderList();
      boxes.b.top = 120;
      rerender();
      animations.b.mockClear();
      showShifted("b", -60, transform(-60));

      rerender();

      expect(animations.b).not.toHaveBeenCalled();
    });

    it.each([
      ["matrix", matrix],
      ["matrix3d", matrix3d],
    ])("glides on from where the row shows when it moves again (%s transform)", (_, transform) => {
      const { rerender } = renderList();
      boxes.b.top = 120;
      rerender();
      const first = glides.b;
      showShifted("b", -60, transform(-60));
      boxes.b.top = 200;

      rerender();

      expect(animations.b).toHaveBeenLastCalledWith([{ transform: "translateY(-140px)" }, { transform: "none" }], expect.objectContaining({ duration: 200 }));
      expect(first.cancel).toHaveBeenCalled();
    });

    it("does not subtract the offset of a glide that finished", () => {
      const { rerender } = renderList();
      boxes.b.top = 120;
      rerender();
      glides.b.playState = "finished";
      showShifted("b", -60, matrix(-60));
      boxes.b.top = 200;

      rerender();

      expect(animations.b).toHaveBeenLastCalledWith([{ transform: "translateY(-20px)" }, { transform: "none" }], expect.anything());
    });

    it("reads a row without a transform as not shifted", () => {
      const { rerender } = renderList();
      boxes.b.top = 120;
      rerender();
      boxes.b.top = 200;

      rerender();

      expect(animations.b).toHaveBeenLastCalledWith([{ transform: "translateY(-80px)" }, { transform: "none" }], expect.anything());
    });
  });

  it("glides a row from its old place to its new one when the same rows show", () => {
    const { rerender } = renderList();
    boxes.b.top = 120;

    rerender();

    expect(animations.b).toHaveBeenCalledWith([{ transform: "translateY(-80px)" }, { transform: "none" }], expect.objectContaining({ duration: 200 }));
    expect(animated()).toEqual(["b"]);
  });

  it("measures places from the list's own top edge", () => {
    const { rerender } = renderList();
    listBox = { top: 500, height: 400 };
    boxes.a.top = 500;
    boxes.b.top = 620;

    rerender();

    expect(animations.b).toHaveBeenCalledWith([{ transform: "translateY(-80px)" }, { transform: "none" }], expect.anything());
  });

  it("does not animate rows that stayed in place", () => {
    const { rerender } = renderList();

    rerender();

    expect(animated()).toEqual([]);
  });

  describe("when the list is itself the scroller", () => {
    let scrollTop: number;

    function scrollBy(amount: number) {
      scrollTop += amount;
      for (const key of Object.keys(boxes)) boxes[key].top -= amount;
    }

    beforeEach(() => {
      scrollTop = 0;
      Object.defineProperty(list, "scrollTop", { get: () => scrollTop, configurable: true });
    });

    it("does not animate rows when the list was scrolled", () => {
      const { rerender } = renderList();
      scrollBy(100);

      rerender();

      expect(animated()).toEqual([]);
    });

    it("still glides a row that was reordered while the list is scrolled", () => {
      const { rerender } = renderList();
      scrollBy(100);
      boxes.a.top += 40;
      boxes.b.top -= 40;

      rerender();

      expect(animations.a).toHaveBeenCalledWith([{ transform: "translateY(-40px)" }, { transform: "none" }], expect.anything());
      expect(animations.b).toHaveBeenCalledWith([{ transform: "translateY(40px)" }, { transform: "none" }], expect.anything());
    });
  });

  it("moves rows at once when a row is added", () => {
    const { rerender } = renderList();
    boxes.c = { top: 80, height: 40 };
    boxes.b.top = 120;
    addRow("c");

    rerender();

    expect(animated()).toEqual([]);
  });

  it("moves rows at once when a row is removed", () => {
    const { rerender } = renderList();
    list.firstElementChild?.remove();
    boxes.b.top = 0;

    rerender();

    expect(animated()).toEqual([]);
  });

  it("moves rows at once when the motion time is 0", () => {
    setToken("--motion-slow", "0ms");
    const { rerender } = renderList();
    boxes.b.top = 120;

    rerender();

    expect(animated()).toEqual([]);
  });

  describe("with whenRowsChange", () => {
    it("glides the rows that stay when a row is added, and not the new row", () => {
      const { rerender } = renderList({ whenRowsChange: true });
      boxes.a.top = 40;
      boxes.c = { top: 0, height: 40 };
      boxes.b.top = 80;
      addRow("c");

      rerender();

      expect(animations.a).toHaveBeenCalledWith([{ transform: "translateY(-40px)" }, { transform: "none" }], expect.anything());
      expect(animations.b).toHaveBeenCalledWith([{ transform: "translateY(-40px)" }, { transform: "none" }], expect.anything());
      expect(animated()).toEqual(["a", "b"]);
    });

    it("glides the rows that stay when a row is removed", () => {
      const { rerender } = renderList({ whenRowsChange: true });
      list.firstElementChild?.remove();
      boxes.b.top = 0;

      rerender();

      expect(animations.b).toHaveBeenCalledWith([{ transform: "translateY(40px)" }, { transform: "none" }], expect.anything());
    });

    it("still moves rows at once when the motion time is 0", () => {
      setToken("--motion-slow", "0ms");
      const { rerender } = renderList({ whenRowsChange: true });
      list.firstElementChild?.remove();
      boxes.b.top = 0;

      rerender();

      expect(animated()).toEqual([]);
    });
  });

  describe("with anchor bottom", () => {
    beforeEach(() => {
      boxes = { x: { top: 200, height: 90 }, y: { top: 300, height: 100 } };
      animations = {};
      list = document.createElement("div");
      list.getBoundingClientRect = () => rect(listBox);
      addRow("x");
      addRow("y");
    });

    function growYUpward() {
      boxes.y = { top: 260, height: 140 };
      boxes.x = { top: 160, height: 90 };
    }

    it("keeps a row put whose bottom edge did not move when the row grows upward", () => {
      const { rerender } = renderList({ anchor: "bottom" });
      growYUpward();

      rerender();

      expect(animated()).toEqual(["x"]);
    });

    it("glides the row above by how far its bottom edge moved", () => {
      const { rerender } = renderList({ anchor: "bottom" });
      growYUpward();

      rerender();

      expect(animations.x).toHaveBeenCalledWith([{ transform: "translateY(40px)" }, { transform: "none" }], expect.objectContaining({ duration: 200 }));
    });

    it("measures by the top edge by default, so the growing row glides too", () => {
      const { rerender } = renderList();
      growYUpward();

      rerender();

      expect(animated()).toEqual(["x", "y"]);
    });

    it("measures places from the list's bottom edge", () => {
      const { rerender } = renderList({ anchor: "bottom" });
      listBox = { top: 0, height: 500 };
      boxes.x = { top: 300, height: 90 };
      boxes.y = { top: 400, height: 100 };

      rerender();

      expect(animated()).toEqual([]);
    });
  });
});
