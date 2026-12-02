import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDebounced } from "../index";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("useDebounced", () => {
  it("starts with the value it is given", () => {
    const { result } = renderHook(() => useDebounced("tulips", 300));

    expect(result.current).toBe("tulips");
  });

  it("settles on a new value after ms", async () => {
    const { result, rerender } = renderHook(({ value }) => useDebounced(value, 300), { initialProps: { value: "tulips" } });

    rerender({ value: "tulip bulbs" });
    expect(result.current).toBe("tulips");
    await wait(299);
    expect(result.current).toBe("tulips");
    await wait(1);

    expect(result.current).toBe("tulip bulbs");
  });

  it("starts the time again with every change", async () => {
    const { result, rerender } = renderHook(({ value }) => useDebounced(value, 300), { initialProps: { value: "t" } });

    rerender({ value: "tu" });
    await wait(200);
    rerender({ value: "tul" });
    await wait(200);
    expect(result.current).toBe("t");
    await wait(100);

    expect(result.current).toBe("tul");
  });

  it("does not restart for a new object with equal content", async () => {
    const { result, rerender } = renderHook(({ value }) => useDebounced(value, 300), { initialProps: { value: { text: "tulips", tags: ["bulb"] } } });

    rerender({ value: { text: "roses", tags: ["shrub"] } });
    await wait(200);
    rerender({ value: { text: "roses", tags: ["shrub"] } });
    await wait(100);

    expect(result.current).toEqual({ text: "roses", tags: ["shrub"] });
  });

  it("settles on the newest object when the content changed", async () => {
    const { result, rerender } = renderHook(({ value }) => useDebounced(value, 300), { initialProps: { value: { text: "tulips" } } });

    rerender({ value: { text: "roses" } });
    rerender({ value: { text: "lilies" } });
    await wait(300);

    expect(result.current).toEqual({ text: "lilies" });
  });
});
