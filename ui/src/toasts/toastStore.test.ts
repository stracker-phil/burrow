import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { dismissToast, resetToasts, shownToasts, toast, useToasts } from "../index";

const messages = () => shownToasts().map((t) => t.message);

afterEach(() => {
  resetToasts();
});

describe("toast", () => {
  it("shows a toast with a count of 1 and returns its id", () => {
    const id = toast("info", "Backup finished");

    expect(shownToasts()).toEqual([{ id, kind: "info", message: "Backup finished", count: 1, action: undefined }]);
  });

  it("lists toasts oldest first", () => {
    toast("info", "First note");
    toast("success", "Second note");

    expect(messages()).toEqual(["First note", "Second note"]);
  });

  describe("the same kind and message again", () => {
    it("adds to the count and keeps the id", () => {
      const first = toast("error", "Disk full");
      const second = toast("error", "Disk full");

      expect(second).toBe(first);
      expect(shownToasts()).toHaveLength(1);
      expect(shownToasts()[0]).toMatchObject({ id: first, count: 2 });
    });

    it("still folds when another toast came in between", () => {
      const first = toast("error", "Disk full");
      toast("info", "Backup finished");

      const again = toast("error", "Disk full");

      expect(again).toBe(first);
      expect(shownToasts().map((t) => [t.message, t.count])).toEqual([
        ["Disk full", 2],
        ["Backup finished", 1],
      ]);
    });

    it("is a new toast once the earlier one was dismissed", () => {
      const first = toast("error", "Disk full");
      dismissToast(first);

      const again = toast("error", "Disk full");

      expect(again).not.toBe(first);
      expect(shownToasts()[0].count).toBe(1);
    });
  });

  it("keeps a different kind with the same message as a second toast", () => {
    const info = toast("info", "Sync is paused");
    const error = toast("error", "Sync is paused");

    expect(error).not.toBe(info);
    expect(shownToasts().map((t) => t.kind)).toEqual(["info", "error"]);
  });

  describe("with an action", () => {
    const action = () => ({ label: "Retry", run: () => {} });

    it("does not fold into a plain toast with the same message", () => {
      toast("error", "Disk full");
      toast("error", "Disk full", action());

      expect(messages()).toEqual(["Disk full", "Disk full"]);
    });

    it("does not fold into another toast with an action", () => {
      toast("error", "Disk full", action());
      toast("error", "Disk full", action());

      expect(messages()).toEqual(["Disk full", "Disk full"]);
    });

    it("is not what a later plain toast folds into", () => {
      toast("error", "Disk full", action());
      toast("error", "Disk full");
      toast("error", "Disk full");

      expect(shownToasts().map((t) => [Boolean(t.action), t.count])).toEqual([
        [true, 1],
        [false, 2],
      ]);
    });
  });

  it("drops the oldest toast when more than 5 show", () => {
    for (const n of [1, 2, 3, 4, 5, 6]) toast("info", `Note ${n}`);

    expect(messages()).toEqual(["Note 2", "Note 3", "Note 4", "Note 5", "Note 6"]);
  });
});

describe("dismissToast", () => {
  it("removes that toast and keeps the others", () => {
    const one = toast("info", "One");
    toast("info", "Two");

    dismissToast(one);

    expect(messages()).toEqual(["Two"]);
  });

  it("changes nothing for an id that is not showing", () => {
    toast("info", "One");

    dismissToast(-1);

    expect(messages()).toEqual(["One"]);
  });
});

describe("resetToasts", () => {
  it("empties the list", () => {
    toast("info", "One");
    toast("error", "Two");

    resetToasts();

    expect(shownToasts()).toEqual([]);
  });
});

describe("useToasts", () => {
  it("renders again with the toasts as they come and go", () => {
    const { result } = renderHook(() => useToasts());
    expect(result.current).toEqual([]);

    let id = 0;
    act(() => {
      id = toast("success", "Saved the filter");
    });
    expect(result.current.map((t) => t.message)).toEqual(["Saved the filter"]);

    act(() => dismissToast(id));
    expect(result.current).toEqual([]);
  });

  it("shows the count of a repeated toast", () => {
    const { result } = renderHook(() => useToasts());

    act(() => {
      toast("info", "Sync is paused");
      toast("info", "Sync is paused");
    });

    expect(result.current.map((t) => t.count)).toEqual([2]);
  });
});
