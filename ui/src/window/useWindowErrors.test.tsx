import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useWindowErrors } from "../index";

function rejectUnhandled(reason: unknown) {
  window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
}

describe("useWindowErrors", () => {
  it("reports the message of an uncaught window error", () => {
    const report = vi.fn();
    renderHook(() => useWindowErrors(report));

    window.dispatchEvent(new ErrorEvent("error", { message: "Cannot read properties of undefined" }));

    expect(report).toHaveBeenCalledWith("Cannot read properties of undefined");
  });

  it.each([
    { name: "an Error", reason: new Error("Boom") },
    { name: "an app error object", reason: { kind: "io", message: "Disk full", code: null } },
    { name: "a plain string", reason: "Plain failure" },
  ])("reports the reason of an unhandled rejection as it is, for $name", ({ reason }) => {
    const report = vi.fn();
    renderHook(() => useWindowErrors(report));

    rejectUnhandled(reason);

    expect(report.mock.calls[0][0]).toBe(reason);
  });

  it.each(["ResizeObserver loop completed with undelivered notifications.", "ResizeObserver loop limit exceeded"])(
    "does not report the browser notice %j",
    (message) => {
      const report = vi.fn();
      renderHook(() => useWindowErrors(report));

      window.dispatchEvent(new ErrorEvent("error", { message }));

      expect(report).not.toHaveBeenCalled();
    },
  );

  it("still reports an error that merely mentions ResizeObserver", () => {
    const report = vi.fn();
    renderHook(() => useWindowErrors(report));

    window.dispatchEvent(new ErrorEvent("error", { message: "Failed in ResizeObserver loop handler" }));

    expect(report).toHaveBeenCalledWith("Failed in ResizeObserver loop handler");
  });

  it("hands later errors to the newest callback", () => {
    const first = vi.fn();
    const second = vi.fn();
    const view = renderHook(({ report }) => useWindowErrors(report), { initialProps: { report: first } });

    view.rerender({ report: second });
    window.dispatchEvent(new ErrorEvent("error", { message: "Late failure" }));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith("Late failure");
  });

  it("reports nothing after unmount", () => {
    const report = vi.fn();
    const view = renderHook(() => useWindowErrors(report));
    view.unmount();

    window.dispatchEvent(new ErrorEvent("error", { message: "Late failure" }));
    rejectUnhandled(new Error("Late rejection"));

    expect(report).not.toHaveBeenCalled();
  });
});
