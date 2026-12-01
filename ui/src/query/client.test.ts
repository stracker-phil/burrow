import { MutationObserver, QueryObserver, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient, invalidate } from "./index";

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function controlledRead<T>() {
  const runs: Array<{ resolve: (value: T) => void; reject: (error: Error) => void }> = [];
  const queryFn = () => new Promise<T>((resolve, reject) => runs.push({ resolve, reject }));
  return { runs, queryFn };
}

describe("createQueryClient", () => {
  const onError = vi.fn();
  let client: QueryClient;
  let unsubscribers: Array<() => void>;

  const watch = (options: ConstructorParameters<typeof QueryObserver>[1]) => {
    const observer = new QueryObserver(client, options);
    unsubscribers.push(observer.subscribe(() => {}));
    return observer;
  };

  beforeEach(() => {
    onError.mockReset();
    unsubscribers = [];
    client = createQueryClient({ onError });
  });

  afterEach(() => {
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    client.clear();
  });

  describe("failed reads", () => {
    it("reports a failing active query once, with the error and the query, and does not retry it", async () => {
      const failure = new Error("disk unreadable");
      let calls = 0;
      watch({
        queryKey: ["projects"],
        queryFn: async () => {
          calls += 1;
          throw failure;
        },
      });

      await vi.waitFor(() => expect(onError).toHaveBeenCalled());
      await settle();

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(failure, client.getQueryCache().find({ queryKey: ["projects"] }));
      expect(calls).toBe(1);
    });

    it("does not report a failing query that is marked quiet", async () => {
      const observer = watch({
        queryKey: ["projects"],
        queryFn: async () => {
          throw new Error("disk unreadable");
        },
        meta: { quiet: true },
      });

      await vi.waitFor(() => expect(observer.getCurrentResult().status).toBe("error"));
      await settle();

      expect(onError).not.toHaveBeenCalled();
    });

    it("hands the failure text of the query's meta to the handler", async () => {
      let failure: string | undefined;
      onError.mockImplementation((_error, query) => {
        failure = query.meta?.failure;
      });
      watch({
        queryKey: ["projects"],
        queryFn: async () => {
          throw new Error("disk unreadable");
        },
        meta: { failure: "Could not load the projects" },
      });

      await vi.waitFor(() => expect(onError).toHaveBeenCalled());

      expect(failure).toBe("Could not load the projects");
    });

    it("reports again when an invalidated read fails again", async () => {
      watch({
        queryKey: ["projects"],
        queryFn: async () => {
          throw new Error("disk unreadable");
        },
      });
      await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));

      invalidate(client, [["projects"]]);

      await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
    });
  });

  describe("successful reads", () => {
    async function mountLoaded() {
      const read = controlledRead<string>();
      const options = { queryKey: ["projects"], queryFn: read.queryFn };
      const observer = watch(options);
      await vi.waitFor(() => expect(read.runs).toHaveLength(1));
      read.runs[0].resolve("rows");
      await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("rows"));
      return { read, options };
    }

    it("does not refetch when the window gets focus", async () => {
      const { read } = await mountLoaded();

      window.dispatchEvent(new Event("focus"));
      await settle();

      expect(read.runs).toHaveLength(1);
    });

    it("does not refetch when the connection comes back", async () => {
      const { read } = await mountLoaded();

      window.dispatchEvent(new Event("online"));
      await settle();

      expect(read.runs).toHaveLength(1);
    });

    it("does not refetch when a second observer mounts on fresh data", async () => {
      const { read, options } = await mountLoaded();

      watch(options);
      await settle();

      expect(read.runs).toHaveLength(1);
    });
  });

  describe("mutations", () => {
    it("runs a failing mutation function once", async () => {
      let calls = 0;
      const mutation = new MutationObserver(client, {
        mutationFn: async () => {
          calls += 1;
          throw new Error("write refused");
        },
      });

      await expect(mutation.mutate()).rejects.toThrow("write refused");
      await settle();

      expect(calls).toBe(1);
    });
  });
});
