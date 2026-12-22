import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePaneSize, type PaneSizeOptions } from "../index";

function renderPane(options: Partial<PaneSizeOptions> = {}) {
  const onStore = vi.fn();
  const view = renderHook((props: Partial<PaneSizeOptions>) => usePaneSize({ stored: null, fallback: 220, min: 120, max: 400, onStore, ...options, ...props }));
  return { ...view, onStore };
}

describe("usePaneSize", () => {
  describe("the size", () => {
    it("is the stored size", () => {
      const { result } = renderPane({ stored: 300 });

      expect(result.current.size).toBe(300);
    });

    it.each([null, undefined])("is the fallback when nothing is stored (%s)", (stored) => {
      const { result } = renderPane({ stored });

      expect(result.current.size).toBe(220);
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, "300" as unknown as number])("is the fallback for a stored size that is no number (%s)", (stored) => {
      const { result } = renderPane({ stored });

      expect(result.current.size).toBe(220);
    });

    it("keeps the stored size inside the limits", () => {
      const { result } = renderPane({ stored: 900 });
      expect(result.current.size).toBe(400);

      const { result: low } = renderPane({ stored: 10 });
      expect(low.current.size).toBe(120);
    });

    it("follows a max that shrinks with the window", () => {
      const { result, rerender } = renderPane({ stored: 300 });

      rerender({ max: 250 });

      expect(result.current.size).toBe(250);
      expect(result.current.max).toBe(250);
    });

    it("hands the limits on for the splitter", () => {
      const { result } = renderPane();

      expect(result.current.min).toBe(120);
      expect(result.current.max).toBe(400);
    });
  });

  describe("while dragging", () => {
    it("is the live size, inside the limits", () => {
      const { result } = renderPane({ stored: 300 });

      act(() => result.current.onResize(350));
      expect(result.current.size).toBe(350);

      act(() => result.current.onResize(999));
      expect(result.current.size).toBe(400);
    });

    it("stores nothing yet", () => {
      const { result, onStore } = renderPane();

      act(() => result.current.onResize(350));

      expect(onStore).not.toHaveBeenCalled();
    });
  });

  describe("committing", () => {
    it("hands the clamped size to onStore", () => {
      const { result, onStore } = renderPane();

      act(() => result.current.onCommit(999));

      expect(onStore).toHaveBeenCalledWith(400);
    });

    it("lets go of the live size, so the stored one shows again", () => {
      const { result, rerender } = renderPane({ stored: 300 });
      act(() => result.current.onResize(350));

      act(() => result.current.onCommit(350));
      rerender({ stored: 350 });
      expect(result.current.size).toBe(350);
      rerender({ stored: 280 });

      expect(result.current.size).toBe(280);
    });
  });

  describe("resetting", () => {
    it("stores the fallback", () => {
      const { result, onStore } = renderPane({ stored: 300 });

      act(() => result.current.onReset());

      expect(onStore).toHaveBeenCalledWith(220);
    });

    it("stores the fallback inside the limits", () => {
      const { result, onStore } = renderPane({ fallback: 50 });

      act(() => result.current.onReset());

      expect(onStore).toHaveBeenCalledWith(120);
    });
  });
});
