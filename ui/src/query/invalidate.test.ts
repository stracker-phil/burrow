import { QueryObserver, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catchUpOnShow, createQueryClient, invalidate, invalidateEvent, refreshed } from "./index";

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function controlledRead<T>() {
  const runs: Array<{ resolve: (value: T) => void; reject: (error: Error) => void }> = [];
  const queryFn = () => new Promise<T>((resolve, reject) => runs.push({ resolve, reject }));
  return { runs, queryFn };
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

function changeVisibility(state: "visible" | "hidden") {
  setVisibility(state);
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("invalidation", () => {
  let client: QueryClient;
  let cleanups: Array<() => void>;

  const watchIn = (target: QueryClient, queryKey: QueryKey, queryFn?: () => Promise<string>) => {
    const observer = new QueryObserver<string>(target, queryFn ? { queryKey, queryFn } : { queryKey });
    cleanups.push(observer.subscribe(() => {}));
    return observer;
  };
  const watch = (queryKey: QueryKey, queryFn?: () => Promise<string>) => watchIn(client, queryKey, queryFn);
  const stateOf = (queryKey: QueryKey) => client.getQueryState(queryKey);
  const install = () => {
    const remove = catchUpOnShow(client);
    cleanups.push(remove);
    return remove;
  };

  async function mountLoaded(queryKey: QueryKey, value = "first", target = client) {
    const read = controlledRead<string>();
    const observer = watchIn(target, queryKey, read.queryFn);
    await vi.waitFor(() => expect(read.runs).toHaveLength(1));
    read.runs[0].resolve(value);
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe(value));
    return { read, observer };
  }

  async function mountRunning(queryKey: QueryKey) {
    const read = controlledRead<string>();
    const observer = watchIn(client, queryKey, read.queryFn);
    await vi.waitFor(() => expect(read.runs).toHaveLength(1));
    return { read, observer };
  }

  beforeEach(() => {
    cleanups = [];
    setVisibility("visible");
    client = createQueryClient({ onError: () => {} });
  });

  afterEach(() => {
    cleanups.forEach((cleanup) => cleanup());
    client.clear();
    Reflect.deleteProperty(document, "visibilityState");
  });

  describe("invalidate", () => {
    it("refetches an idle active query once", async () => {
      const { read } = await mountLoaded(["projects"]);

      invalidate(client, [["projects"]]);
      await vi.waitFor(() => expect(read.runs).toHaveLength(2));
      await settle();

      expect(read.runs).toHaveLength(2);
    });

    it("marks an inactive query stale without fetching, and fetches when an observer mounts afterwards", async () => {
      const read = controlledRead<string>();
      client.setQueryDefaults(["projects"], { queryFn: read.queryFn });
      client.setQueryData(["projects"], "cached");

      invalidate(client, [["projects"]]);
      await settle();

      expect(read.runs).toHaveLength(0);
      expect(stateOf(["projects"])?.isInvalidated).toBe(true);

      watch(["projects"]);

      await vi.waitFor(() => expect(read.runs).toHaveLength(1));
    });

    it("does not restart a running fetch, and reads once more after it, ending on the second result", async () => {
      const { read, observer } = await mountRunning(["projects"]);

      invalidate(client, [["projects"]]);
      await settle();
      expect(read.runs).toHaveLength(1);

      read.runs[0].resolve("first");
      await vi.waitFor(() => expect(read.runs).toHaveLength(2));
      read.runs[1].resolve("second");

      await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("second"));
      await settle();
      expect(read.runs).toHaveLength(2);
    });

    it("costs one more read however many events arrive during one fetch", async () => {
      const { read } = await mountRunning(["projects"]);

      invalidate(client, [["projects"]]);
      invalidate(client, [["projects"]]);
      invalidate(client, [["projects"]]);
      read.runs[0].resolve("first");
      await vi.waitFor(() => expect(read.runs).toHaveLength(2));
      read.runs[1].resolve("second");
      await settle();

      expect(read.runs).toHaveLength(2);
    });

    it("queues one further run when an event arrives during the rerun's own fetch", async () => {
      const { read, observer } = await mountRunning(["projects"]);
      invalidate(client, [["projects"]]);
      read.runs[0].resolve("one");
      await vi.waitFor(() => expect(read.runs).toHaveLength(2));

      invalidate(client, [["projects"]]);
      await settle();
      expect(read.runs).toHaveLength(2);
      read.runs[1].resolve("two");
      await vi.waitFor(() => expect(read.runs).toHaveLength(3));
      read.runs[2].resolve("three");

      await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("three"));
      await settle();
      expect(read.runs).toHaveLength(3);
    });

    it("still reads again when the fetch an event arrived during is rejected", async () => {
      const { read, observer } = await mountRunning(["projects"]);
      invalidate(client, [["projects"]]);

      read.runs[0].reject(new Error("disk unreadable"));
      await vi.waitFor(() => expect(read.runs).toHaveLength(2));
      read.runs[1].resolve("second");

      await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("second"));
    });

    it("does not read in a hidden window and leaves the active query stale", async () => {
      const { read } = await mountLoaded(["projects"]);
      setVisibility("hidden");

      invalidate(client, [["projects"]]);
      await settle();

      expect(read.runs).toHaveLength(1);
      expect(stateOf(["projects"])?.isInvalidated).toBe(true);
    });

    describe("matching keys", () => {
      it("invalidates the queries under a key prefix and leaves other keys alone", async () => {
        const nested = await mountLoaded(["a", 1]);
        const other = await mountLoaded(["b"]);

        invalidate(client, [["a"]]);

        await vi.waitFor(() => expect(nested.read.runs).toHaveLength(2));
        await settle();
        expect(other.read.runs).toHaveLength(1);
      });

      it("refetches a query matching two of the given keys once", async () => {
        const { read } = await mountLoaded(["a", 1]);

        invalidate(client, [["a"], ["a", 1]]);
        await vi.waitFor(() => expect(read.runs).toHaveLength(2));
        await settle();

        expect(read.runs).toHaveLength(2);
      });

      describe("which cached queries go stale", () => {
        const stale = (queryKey: QueryKey) => stateOf(queryKey)?.isInvalidated;
        const cache = (...keys: QueryKey[]) => keys.forEach((key) => client.setQueryData(key, "cached"));

        it("marks a query whose key starts with the given key", () => {
          cache(["issues", "open", 2], ["notes"]);

          invalidate(client, [["issues"]]);

          expect(stale(["issues", "open", 2])).toBe(true);
          expect(stale(["notes"])).toBe(false);
        });

        it("marks a query with exactly the given key", () => {
          cache(["issues", "open"], ["issues", "closed"]);

          invalidate(client, [["issues", "open"]]);

          expect(stale(["issues", "open"])).toBe(true);
          expect(stale(["issues", "closed"])).toBe(false);
        });

        it("leaves a shorter query alone when the given key is longer", () => {
          cache(["issues"]);

          invalidate(client, [["issues", "open"]]);

          expect(stale(["issues"])).toBe(false);
        });

        it("leaves a query alone when the given key is not a prefix of its key", () => {
          cache(["issues", "open"], ["archive", "issues"]);

          invalidate(client, [["open"], ["issues", "closed"]]);

          expect(stale(["issues", "open"])).toBe(false);
          expect(stale(["archive", "issues"])).toBe(false);
        });

        it("tells a number from the same digits as text", () => {
          cache(["issues", 1], ["issues", "1"]);

          invalidate(client, [["issues", 1]]);

          expect(stale(["issues", 1])).toBe(true);
          expect(stale(["issues", "1"])).toBe(false);
        });

        it("marks every query for the empty key", () => {
          cache(["issues"], ["notes", 3], ["tags", "a", "b"]);

          invalidate(client, [[]]);

          expect(stale(["issues"])).toBe(true);
          expect(stale(["notes", 3])).toBe(true);
          expect(stale(["tags", "a", "b"])).toBe(true);
        });

        it("matches an object part partially, as the query cache does", () => {
          cache(["issues", { list: "a", page: 2 }], ["issues", { list: "b" }]);

          invalidate(client, [["issues", { list: "a" }]]);

          expect(stale(["issues", { list: "a", page: 2 }])).toBe(true);
          expect(stale(["issues", { list: "b" }])).toBe(false);
        });

        it("marks the queries of plain and object keys given together", () => {
          cache(["notes", 1], ["issues", { list: "a", page: 2 }], ["issues", { list: "b" }], ["tags"]);

          invalidate(client, [["notes"], ["issues", { list: "a" }]]);

          expect(stale(["notes", 1])).toBe(true);
          expect(stale(["issues", { list: "a", page: 2 }])).toBe(true);
          expect(stale(["issues", { list: "b" }])).toBe(false);
          expect(stale(["tags"])).toBe(false);
        });
      });

      it("does nothing for an empty list of keys", async () => {
        const { read } = await mountLoaded(["a"]);

        invalidate(client, []);
        await settle();

        expect(read.runs).toHaveLength(1);
        expect(stateOf(["a"])?.isInvalidated).toBe(false);
      });
    });
  });

  describe("invalidateEvent", () => {
    type ProjectEvent = "project-changed" | "tag-changed";
    const table = { "project-changed": [["projects"], ["tags"]] };

    it("refetches the keys listed for the event", async () => {
      const projects = await mountLoaded(["projects"]);
      const tags = await mountLoaded(["tags"]);
      const notes = await mountLoaded(["notes"]);

      invalidateEvent<ProjectEvent>(client, table, "project-changed");

      await vi.waitFor(() => expect(projects.read.runs).toHaveLength(2));
      await vi.waitFor(() => expect(tags.read.runs).toHaveLength(2));
      await settle();
      expect(notes.read.runs).toHaveLength(1);
    });

    it("does nothing for an event without an entry", async () => {
      const { read } = await mountLoaded(["projects"]);

      invalidateEvent<ProjectEvent>(client, table, "tag-changed");
      await settle();

      expect(read.runs).toHaveLength(1);
      expect(stateOf(["projects"])?.isInvalidated).toBe(false);
    });

    it("refetches the keys an entry returns for the payload", async () => {
      const dayTable = { "day-changed": (day: string) => [["entries", day]] };
      const changed = await mountLoaded(["entries", "2026-03-02"]);
      const other = await mountLoaded(["entries", "2026-03-03"]);

      invalidateEvent<"day-changed", string>(client, dayTable, "day-changed", "2026-03-02");

      await vi.waitFor(() => expect(changed.read.runs).toHaveLength(2));
      await settle();
      expect(other.read.runs).toHaveLength(1);
    });
  });

  describe("refreshed", () => {
    it("resolves after the shown query has read again, with its data updated", async () => {
      const { read, observer } = await mountLoaded(["projects"]);
      let done = false;

      const refreshing = refreshed(client, [["projects"]]).then(() => {
        done = true;
      });
      await vi.waitFor(() => expect(read.runs).toHaveLength(2));
      await settle();
      expect(done).toBe(false);
      read.runs[1].resolve("second");
      await refreshing;

      expect(done).toBe(true);
      expect(observer.getCurrentResult().data).toBe("second");
    });

    it("waits for the rerun of a read that was already running", async () => {
      const { read, observer } = await mountRunning(["projects"]);
      let done = false;

      const refreshing = refreshed(client, [["projects"]]).then(() => {
        done = true;
      });
      read.runs[0].resolve("first");
      await vi.waitFor(() => expect(read.runs).toHaveLength(2));
      await settle();
      expect(done).toBe(false);
      read.runs[1].resolve("second");
      await refreshing;

      expect(observer.getCurrentResult().data).toBe("second");
    });

    it("resolves at once for no keys, without reading", async () => {
      const { read } = await mountLoaded(["projects"]);

      await expect(refreshed(client, [])).resolves.toBeUndefined();

      expect(read.runs).toHaveLength(1);
    });
  });

  describe("catchUpOnShow", () => {
    it("fetches a query that went stale while hidden once the window shows, and only once", async () => {
      install();
      const { read } = await mountLoaded(["projects"]);
      setVisibility("hidden");
      invalidate(client, [["projects"]]);

      changeVisibility("visible");
      await vi.waitFor(() => expect(read.runs).toHaveLength(2));
      read.runs[1].resolve("second");
      await settle();
      document.dispatchEvent(new Event("visibilitychange"));
      await settle();

      expect(read.runs).toHaveLength(2);
    });

    it("does not refetch a query that is not stale", async () => {
      install();
      const { read } = await mountLoaded(["projects"]);

      changeVisibility("visible");
      await settle();

      expect(read.runs).toHaveLength(1);
    });

    it("does not fetch a stale query nobody shows", async () => {
      install();
      const read = controlledRead<string>();
      client.setQueryDefaults(["projects"], { queryFn: read.queryFn });
      client.setQueryData(["projects"], "cached");
      setVisibility("hidden");
      invalidate(client, [["projects"]]);

      changeVisibility("visible");
      await settle();

      expect(read.runs).toHaveLength(0);
    });

    it("fetches nothing after it is removed", async () => {
      const remove = install();
      const { read } = await mountLoaded(["projects"]);
      setVisibility("hidden");
      invalidate(client, [["projects"]]);

      remove();
      changeVisibility("visible");
      await settle();

      expect(read.runs).toHaveLength(1);
    });

    it("does not fetch when visibilitychange arrives while the window is still hidden", async () => {
      install();
      const { read } = await mountLoaded(["projects"]);
      setVisibility("hidden");
      invalidate(client, [["projects"]]);

      document.dispatchEvent(new Event("visibilitychange"));
      await settle();

      expect(read.runs).toHaveLength(1);
    });

    it("leaves an event during a running fetch to the showing: no rerun while hidden, one fetch on show", async () => {
      install();
      const { read } = await mountRunning(["projects"]);
      setVisibility("hidden");
      invalidate(client, [["projects"]]);

      read.runs[0].resolve("first");
      await vi.waitFor(() => expect(stateOf(["projects"])?.status).toBe("success"));
      await settle();
      expect(read.runs).toHaveLength(1);
      expect(stateOf(["projects"])?.isInvalidated).toBe(true);

      changeVisibility("visible");

      await vi.waitFor(() => expect(read.runs).toHaveLength(2));
      read.runs[1].resolve("second");
      await settle();
      expect(read.runs).toHaveLength(2);
    });
  });

  describe("independent clients", () => {
    it("does not fetch in one client when another is invalidated", async () => {
      const other = createQueryClient({ onError: () => {} });
      try {
        const mine = await mountLoaded(["projects"]);
        const theirs = await mountLoaded(["projects"], "first", other);

        invalidate(client, [["projects"]]);

        await vi.waitFor(() => expect(mine.read.runs).toHaveLength(2));
        await settle();
        expect(theirs.read.runs).toHaveLength(1);
      } finally {
        cleanups.forEach((cleanup) => cleanup());
        cleanups = [];
        other.clear();
      }
    });
  });
});
