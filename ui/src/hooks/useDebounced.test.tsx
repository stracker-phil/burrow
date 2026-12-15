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

  describe("with maxWaitMs", () => {
    type Props = { value: string; maxWaitMs?: number };
    const setup = (maxWaitMs?: number) => {
      const hook = renderHook(({ value, maxWaitMs: max }: Props) => useDebounced(value, 300, { maxWaitMs: max }), {
        initialProps: { value: "v0", maxWaitMs },
      });
      const typeEvery100 = async (from: number, to: number) => {
        for (let n = from; n <= to; n++) {
          hook.rerender({ value: `v${n}`, maxWaitMs });
          if (n < to) await wait(100);
        }
      };
      return { ...hook, typeEvery100 };
    };

    it("never settles while changes keep coming faster than ms without it", async () => {
      const { result, typeEvery100 } = setup();

      await typeEvery100(1, 12);

      expect(result.current).toBe("v0");
    });

    it("settles on the latest value 600ms after the first change while changes keep coming", async () => {
      const { result, typeEvery100 } = setup(600);

      await typeEvery100(1, 6);
      expect(result.current).toBe("v0");
      await wait(100);

      expect(result.current).toBe("v6");
    });

    it("counts the next max wait from the first change after a settle", async () => {
      const { result, typeEvery100 } = setup(600);
      await typeEvery100(1, 6);
      await wait(100);
      expect(result.current).toBe("v6");

      await typeEvery100(7, 12);
      expect(result.current).toBe("v6");
      await wait(100);

      expect(result.current).toBe("v12");
    });

    it("settles a single change after ms", async () => {
      const { result, rerender } = setup(600);

      rerender({ value: "v1", maxWaitMs: 600 });
      await wait(299);
      expect(result.current).toBe("v0");
      await wait(1);

      expect(result.current).toBe("v1");
    });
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
