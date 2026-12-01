import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { isDocumentVisible, useDocumentVisible } from "../index";

function setDocumentVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  delete (document as { visibilityState?: unknown }).visibilityState;
});

describe("isDocumentVisible", () => {
  it("follows the document's visibility", () => {
    expect(isDocumentVisible()).toBe(true);

    setDocumentVisibility("hidden");

    expect(isDocumentVisible()).toBe(false);
  });
});

describe("useDocumentVisible", () => {
  it("is true while the window shows", () => {
    const { result } = renderHook(() => useDocumentVisible());

    expect(result.current).toBe(true);
  });

  it("is false when the window starts hidden", () => {
    setDocumentVisibility("hidden");

    const { result } = renderHook(() => useDocumentVisible());

    expect(result.current).toBe(false);
  });

  it("follows the window as it hides and shows again", () => {
    const { result } = renderHook(() => useDocumentVisible());

    act(() => setDocumentVisibility("hidden"));
    expect(result.current).toBe(false);

    act(() => setDocumentVisibility("visible"));
    expect(result.current).toBe(true);
  });
});
