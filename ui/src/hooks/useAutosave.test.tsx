import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushAutosaves, useAutosave } from "../index";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(options: { delayMs?: number; maxWaitMs?: number; save?: (value: string) => Promise<void> } = {}) {
  const saved: string[] = [];
  const errors: unknown[] = [];
  const save = options.save ?? ((value: string) => {
    saved.push(value);
    return Promise.resolve();
  });
  const hook = renderHook(() =>
    useAutosave<string>({
      delayMs: options.delayMs ?? 500,
      maxWaitMs: options.maxWaitMs,
      save,
      onError: (error) => errors.push(error),
    }),
  );
  return { ...hook, saved, errors };
}

describe("useAutosave", () => {
  it("saves the latest draft once after a pause of delayMs", async () => {
    const { result, saved } = setup({ delayMs: 500 });

    act(() => result.current.change("Plant tulips"));
    await wait(200);
    act(() => result.current.change("Plant tulips in March"));
    await wait(499);
    expect(saved).toEqual([]);
    await wait(1);
    await wait(2000);

    expect(saved).toEqual(["Plant tulips in March"]);
    expect(result.current.isDirty()).toBe(false);
  });

  describe("steady changes", () => {
    it("never saves without maxWaitMs", async () => {
      const { result, saved } = setup({ delayMs: 500 });

      for (let i = 1; i <= 10; i++) {
        act(() => result.current.change(`Draft ${i}`));
        await wait(400);
      }

      expect(saved).toEqual([]);
      expect(result.current.isDirty()).toBe(true);
    });

    it("saves the newest value maxWaitMs after the first unsaved change", async () => {
      const { result, saved } = setup({ delayMs: 500, maxWaitMs: 1200 });

      act(() => result.current.change("Draft 1"));
      await wait(400);
      act(() => result.current.change("Draft 2"));
      await wait(400);
      act(() => result.current.change("Draft 3"));
      await wait(399);
      expect(saved).toEqual([]);
      await wait(1);

      expect(saved).toEqual(["Draft 3"]);
    });

    it("saves again later while the changes continue", async () => {
      const { result, saved } = setup({ delayMs: 500, maxWaitMs: 1000 });

      for (let i = 1; i <= 10; i++) {
        act(() => result.current.change(`Draft ${i}`));
        await wait(300);
      }

      expect(saved.length).toBeGreaterThanOrEqual(2);
      expect(saved[0]).toBe("Draft 4");
      expect(saved.at(-1)).not.toBe("Draft 10");
    });
  });

  describe("flush", () => {
    it("saves now and resolves after the save", async () => {
      const gate = deferred();
      const finished: string[] = [];
      const { result } = setup({
        save: async (value) => {
          await gate.promise;
          finished.push(value);
        },
      });

      act(() => result.current.change("Water the ferns"));
      let done = false;
      const flushing = result.current.flush().then(() => {
        done = true;
      });
      await wait(0);
      expect(done).toBe(false);
      gate.resolve();
      await act(() => flushing);

      expect(finished).toEqual(["Water the ferns"]);
      expect(done).toBe(true);
      expect(result.current.isDirty()).toBe(false);
    });

    it("stays dirty while the save is in flight, so a quit handler waits for it", async () => {
      const gate = deferred();
      const { result } = setup({ save: () => gate.promise });

      act(() => result.current.change("Water the ferns"));
      const flushing = result.current.flush();
      await wait(0);
      expect(result.current.isDirty()).toBe(true);

      gate.resolve();
      await act(() => flushing);
      expect(result.current.isDirty()).toBe(false);
    });

    it("stays dirty while a save started by the pause is in flight", async () => {
      const gate = deferred();
      const { result } = setup({ delayMs: 500, save: () => gate.promise });

      act(() => result.current.change("Prune the roses"));
      await wait(500);
      expect(result.current.isDirty()).toBe(true);

      gate.resolve();
      await wait(0);
      expect(result.current.isDirty()).toBe(false);
    });

    it("does not save again when the pause elapses afterwards", async () => {
      const { result, saved } = setup({ delayMs: 500 });

      act(() => result.current.change("Water the ferns"));
      await act(() => result.current.flush());
      await wait(2000);

      expect(saved).toEqual(["Water the ferns"]);
    });

    it("does not save when nothing is dirty", async () => {
      const { result, saved } = setup();

      await act(() => result.current.flush());
      act(() => result.current.change("Water the ferns"));
      await act(() => result.current.flush());
      await act(() => result.current.flush());

      expect(saved).toEqual(["Water the ferns"]);
    });

    it("waits for the save in flight before a second save starts", async () => {
      const gates = [deferred(), deferred()];
      const events: string[] = [];
      let started = 0;
      const { result } = setup({
        save: async (value) => {
          const gate = gates[started++];
          events.push(`start ${value}`);
          await gate.promise;
          events.push(`end ${value}`);
        },
      });

      act(() => result.current.change("Draft 1"));
      const first = result.current.flush();
      await wait(0);
      act(() => result.current.change("Draft 2"));
      const second = result.current.flush();
      await wait(0);
      expect(events).toEqual(["start Draft 1"]);

      gates[0].resolve();
      await wait(0);
      expect(events).toEqual(["start Draft 1", "end Draft 1", "start Draft 2"]);
      gates[1].resolve();
      await act(() => Promise.all([first, second]));

      expect(events).toEqual(["start Draft 1", "end Draft 1", "start Draft 2", "end Draft 2"]);
    });
  });

  describe("a failing save", () => {
    it("reports the thrown value to onError", async () => {
      const failure = new Error("Disk is full");
      const { result, errors } = setup({ save: () => Promise.reject(failure) });

      act(() => result.current.change("Water the ferns"));
      await act(() => result.current.flush());

      expect(errors).toEqual([failure]);
    });

    it("stays dirty and the next flush retries", async () => {
      const saved: string[] = [];
      let attempt = 0;
      const { result, errors } = setup({
        save: (value) => {
          if (++attempt === 1) return Promise.reject(new Error("Disk is full"));
          saved.push(value);
          return Promise.resolve();
        },
      });

      act(() => result.current.change("Water the ferns"));
      await act(() => result.current.flush());
      expect(result.current.isDirty()).toBe(true);
      expect(saved).toEqual([]);

      await act(() => result.current.flush());

      expect(saved).toEqual(["Water the ferns"]);
      expect(result.current.isDirty()).toBe(false);
      expect(errors).toHaveLength(1);
    });
  });

  describe("reset", () => {
    it("keeps a draft dropped during a failing save dropped", async () => {
      const gate = deferred();
      const { result, errors } = setup({ save: () => gate.promise });

      act(() => result.current.change("Water the ferns"));
      const flushing = result.current.flush();
      await wait(0);
      act(() => result.current.reset());
      const failure = new Error("Disk is full");
      gate.reject(failure);
      await act(() => flushing);

      expect(result.current.isDirty()).toBe(false);
      expect(errors).toEqual([failure]);
    });

    it("drops the draft so no save happens", async () => {
      const { result, saved } = setup({ delayMs: 500, maxWaitMs: 1000 });

      act(() => result.current.change("Water the ferns"));
      act(() => result.current.reset());
      await wait(3000);
      await act(() => result.current.flush());

      expect(saved).toEqual([]);
      expect(result.current.isDirty()).toBe(false);
    });

    it("drops a draft that waits behind a running save", async () => {
      const gate = deferred();
      const saved: string[] = [];
      const { result } = setup({
        save: (value) => {
          saved.push(value);
          return saved.length === 1 ? gate.promise : Promise.resolve();
        },
      });
      act(() => result.current.change("Water the ferns"));
      const first = result.current.flush();
      await wait(0);
      act(() => result.current.change("Water the ferns twice"));
      const second = result.current.flush();

      act(() => result.current.reset());
      gate.resolve();
      await act(() => Promise.all([first, second]));

      expect(saved).toEqual(["Water the ferns"]);
    });
  });

  describe("the save a draft goes to", () => {
    /** A note editor that keeps its autosave while the open note changes. */
    function renderNotes() {
      const saved: string[] = [];
      const gate = deferred();
      const hook = renderHook(
        ({ note }: { note: string }) =>
          useAutosave<string>({
            delayMs: 500,
            save: (text) => {
              saved.push(`${note}: ${text}`);
              return saved.length === 1 ? gate.promise : Promise.resolve();
            },
            onError: () => undefined,
          }),
        { initialProps: { note: "Garden" } },
      );
      return { ...hook, saved, gate };
    }

    it("is the save of the note it was typed in, even when it runs after a switch", async () => {
      const { result, rerender, saved, gate } = renderNotes();
      act(() => result.current.change("Plant tulips"));
      const first = result.current.flush();
      await wait(0);
      act(() => result.current.change("Plant tulips in March"));
      const second = result.current.flush();

      rerender({ note: "Kitchen" });
      gate.resolve();
      await act(() => Promise.all([first, second]));

      expect(saved).toEqual(["Garden: Plant tulips", "Garden: Plant tulips in March"]);
    });

    it("is the save of the note it was typed in when the pause ends after a switch", async () => {
      const { result, rerender, saved, gate } = renderNotes();
      gate.resolve();
      act(() => result.current.change("Plant tulips"));

      rerender({ note: "Kitchen" });
      await wait(500);
      await wait(0);

      expect(saved).toEqual(["Garden: Plant tulips"]);
    });
  });

  describe("when the window goes away", () => {
    it("saves a waiting draft at once on unmount", async () => {
      const { result, unmount, saved } = setup({ delayMs: 5000 });
      act(() => result.current.change("Prune the roses"));

      unmount();
      await wait(0);

      expect(saved).toEqual(["Prune the roses"]);
    });

    it("saves a waiting draft at once when the window hides", async () => {
      const { result, saved } = setup({ delayMs: 5000 });
      act(() => result.current.change("Prune the roses"));
      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");

      try {
        document.dispatchEvent(new Event("visibilitychange"));
        await wait(0);
      } finally {
        visibility.mockRestore();
      }

      expect(saved).toEqual(["Prune the roses"]);
    });

    it("saves a waiting draft at once when the page unloads", async () => {
      const { result, saved } = setup({ delayMs: 5000 });
      act(() => result.current.change("Prune the roses"));

      window.dispatchEvent(new Event("pagehide"));
      await wait(0);

      expect(saved).toEqual(["Prune the roses"]);
    });
  });

  describe("flushAutosaves", () => {
    it("saves the waiting draft of every mounted autosave and resolves after the saves", async () => {
      const gate = deferred();
      const notes = setup({ delayMs: 5000 });
      const title = setup({ delayMs: 5000, save: () => gate.promise });
      act(() => notes.result.current.change("Prune the roses"));
      act(() => title.result.current.change("Garden"));

      let done = false;
      const flushing = flushAutosaves().then(() => {
        done = true;
      });
      await wait(0);

      expect(notes.saved).toEqual(["Prune the roses"]);
      expect(done).toBe(false);
      gate.resolve();
      await act(() => flushing);
      expect(done).toBe(true);
    });
  });
});
