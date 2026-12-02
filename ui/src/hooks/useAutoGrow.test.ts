import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useAutoGrow } from "../index";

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
