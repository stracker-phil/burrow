import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyTextSize, useAutoGrow } from "../index";

function textarea(metrics: { scrollHeight: number; offsetHeight: number; clientHeight: number }) {
  const field = document.createElement("textarea");
  for (const [name, value] of Object.entries(metrics)) {
    Object.defineProperty(field, name, { configurable: true, get: () => value });
  }
  return field;
}

describe("useAutoGrow", () => {
  it("sets the height to the scroll height", () => {
    const field = textarea({ scrollHeight: 84, offsetHeight: 40, clientHeight: 40 });

    renderHook(() => useAutoGrow({ current: field }, "tulips\nroses\nlilies"));

    expect(field.style.height).toBe("84px");
  });

  it("adds the border to the scroll height", () => {
    const field = textarea({ scrollHeight: 84, offsetHeight: 44, clientHeight: 40 });

    renderHook(() => useAutoGrow({ current: field }, "tulips"));

    expect(field.style.height).toBe("88px");
  });

  it("refits when the value changes", () => {
    let scrollHeight = 40;
    const field = document.createElement("textarea");
    Object.defineProperty(field, "scrollHeight", { configurable: true, get: () => scrollHeight });
    Object.defineProperty(field, "offsetHeight", { configurable: true, get: () => 40 });
    Object.defineProperty(field, "clientHeight", { configurable: true, get: () => 40 });
    const ref = { current: field };
    const { rerender } = renderHook(({ value }) => useAutoGrow(ref, value), { initialProps: { value: "tulips" } });
    expect(field.style.height).toBe("40px");

    scrollHeight = 120;
    rerender({ value: "tulips\nroses\nlilies\ndaisies" });

    expect(field.style.height).toBe("120px");
  });

  it("does nothing while the ref holds no element", () => {
    expect(() => renderHook(() => useAutoGrow({ current: null }, "tulips"))).not.toThrow();
  });
});

describe("useAutoGrow when the lines rewrap", () => {
  let resized: (() => void) | undefined;
  let metrics: { scrollHeight: number; width: number };

  beforeEach(() => {
    resized = undefined;
    metrics = { scrollHeight: 40, width: 300 };
    class CapturingObserver {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {
        resized = undefined;
      }
    }
    vi.stubGlobal("ResizeObserver", CapturingObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute("style");
  });

  function field() {
    const element = document.createElement("textarea");
    Object.defineProperty(element, "scrollHeight", { configurable: true, get: () => metrics.scrollHeight });
    Object.defineProperty(element, "offsetHeight", { configurable: true, get: () => 40 });
    Object.defineProperty(element, "clientHeight", { configurable: true, get: () => 40 });
    Object.defineProperty(element, "clientWidth", { configurable: true, get: () => metrics.width });
    return element;
  }

  it("refits when the field gets narrower, as after a splitter drag or a window resize", () => {
    const element = field();
    renderHook(() => useAutoGrow({ current: element }, "tulips roses lilies daisies"));

    metrics = { scrollHeight: 80, width: 150 };
    act(() => resized?.());

    expect(element.style.height).toBe("80px");
  });

  it("refits when the text size changes", async () => {
    const element = field();
    renderHook(() => useAutoGrow({ current: element }, "tulips roses lilies daisies"));

    metrics = { ...metrics, scrollHeight: 120 };
    await act(async () => applyTextSize({ ui: 17, data: 16 }));

    expect(element.style.height).toBe("120px");
  });

  it("stops watching once it is gone", async () => {
    const element = field();
    const { unmount } = renderHook(() => useAutoGrow({ current: element }, "tulips"));
    unmount();

    metrics = { scrollHeight: 120, width: 150 };
    await act(async () => applyTextSize({ ui: 17, data: 16 }));

    expect(resized).toBeUndefined();
    expect(element.style.height).toBe("40px");
  });
});
