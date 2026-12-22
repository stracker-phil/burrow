import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosave, flushAutosaves } from "../index";
import { resetWindowState } from "../testing";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function layoutStore(options: { maxWaitMs?: number } = {}) {
  const saved: string[] = [];
  const errors: unknown[] = [];
  const autosave = createAutosave<string>({
    delayMs: 500,
    maxWaitMs: options.maxWaitMs,
    save: (value) => {
      saved.push(value);
      return Promise.resolve();
    },
    onError: (error) => errors.push(error),
  });
  return { autosave, saved, errors };
}

describe("createAutosave", () => {
  it("saves the latest draft once after a pause, without React", async () => {
    const { autosave, saved } = layoutStore();
    autosave.change("sidebar hidden");
    autosave.change("sidebar shown");
    expect(autosave.isDirty()).toBe(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(saved).toEqual(["sidebar shown"]);
    expect(autosave.isDirty()).toBe(false);
  });

  it("saves during steady changes after maxWaitMs", async () => {
    const { autosave, saved } = layoutStore({ maxWaitMs: 1000 });
    for (let step = 1; step <= 4; step += 1) {
      autosave.change(`width ${step * 10}`);
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(saved).toEqual(["width 40"]);
  });

  it("is saved by flushAutosaves", async () => {
    const { autosave, saved } = layoutStore();
    autosave.change("inspector open");
    await flushAutosaves();
    expect(saved).toEqual(["inspector open"]);
  });

  it("saves a waiting draft when the page unloads", async () => {
    const { autosave, saved } = layoutStore();
    autosave.change("tab: activity");
    window.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(0);
    expect(saved).toEqual(["tab: activity"]);
  });

  it("reports a failed save and stays dirty", async () => {
    const failure = new Error("disk full");
    const errors: unknown[] = [];
    const autosave = createAutosave<string>({ delayMs: 500, save: () => Promise.reject(failure), onError: (e) => errors.push(e) });
    autosave.change("group folded");
    await autosave.flush();
    expect(errors).toEqual([failure]);
    expect(autosave.isDirty()).toBe(true);
  });

  describe("dispose", () => {
    it("saves the waiting draft", async () => {
      const { autosave, saved } = layoutStore();
      autosave.change("sidebar hidden");
      await autosave.dispose();
      expect(saved).toEqual(["sidebar hidden"]);
    });

    it("leaves flushAutosaves and the unload save", async () => {
      const { autosave, saved } = layoutStore();
      await autosave.dispose();
      autosave.change("after dispose");
      await flushAutosaves();
      window.dispatchEvent(new Event("pagehide"));
      await vi.advanceTimersByTimeAsync(0);
      expect(saved).toEqual([]);
    });
  });

  it("is forgotten unsaved by resetWindowState", async () => {
    const { autosave, saved } = layoutStore();
    autosave.change("left over from a test");
    resetWindowState();
    await flushAutosaves();
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved).toEqual([]);
  });
});
