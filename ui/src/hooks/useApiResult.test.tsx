import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useApiResult, type ApiResultOptions } from "../index";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface Props {
  id: string | null;
  options?: ApiResultOptions<unknown>;
}

function renderResult(fetcher: (id: string) => Promise<string>, initial: Props) {
  return renderHook(
    ({ id, options }: Props) => useApiResult<string, unknown>(id, () => fetcher(id as string), options),
    { initialProps: initial },
  );
}

describe("useApiResult", () => {
  it("is loading without data until the fetcher replies", async () => {
    const reply = deferred<string>();
    const { result } = renderResult(() => reply.promise, { id: "tulips" });

    expect(result.current).toMatchObject({ state: "loading", data: null, error: null });
    await act(async () => reply.resolve("Tulip bulbs"));

    expect(result.current).toMatchObject({ state: "loaded", data: "Tulip bulbs", error: null });
  });

  it("stays loading and never fetches for a null key", async () => {
    const fetcher = vi.fn(() => Promise.resolve("Tulip bulbs"));
    const { result } = renderResult(fetcher, { id: null });

    await wait(1000);

    expect(result.current.state).toBe("loading");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fetches once the key changes from null to a value", async () => {
    const { result, rerender } = renderResult((id) => Promise.resolve(`Bed ${id}`), { id: null });

    rerender({ id: "north" });
    await wait(0);

    expect(result.current).toMatchObject({ state: "loaded", data: "Bed north" });
  });

  it("drops a late reply for an earlier key", async () => {
    const replies: Record<string, Deferred<string>> = { north: deferred(), south: deferred() };
    const { result, rerender } = renderResult((id) => replies[id].promise, { id: "north" });

    rerender({ id: "south" });
    await act(async () => replies.south.resolve("South bed"));
    await act(async () => replies.north.resolve("North bed"));

    expect(result.current).toMatchObject({ state: "loaded", data: "South bed" });
  });

  it("drops a late failure for an earlier key", async () => {
    const replies: Record<string, Deferred<string>> = { north: deferred(), south: deferred() };
    const onError = vi.fn();
    const { result, rerender } = renderResult((id) => replies[id].promise, { id: "north", options: { onError } });

    rerender({ id: "south", options: { onError } });
    await act(async () => replies.south.resolve("South bed"));
    await act(async () => replies.north.reject(new Error("North bed is frozen")));

    expect(result.current).toMatchObject({ state: "loaded", data: "South bed" });
    expect(onError).not.toHaveBeenCalled();
  });

  it("ignores a reply that arrives after unmount", async () => {
    const reply = deferred<string>();
    const onError = vi.fn();
    const { result, unmount } = renderResult(() => reply.promise, { id: "tulips", options: { onError } });

    unmount();
    await act(async () => reply.reject(new Error("Greenhouse is closed")));

    expect(result.current.state).toBe("loading");
    expect(onError).not.toHaveBeenCalled();
  });

  describe("when the fetcher fails", () => {
    it("gives the failed state with the thrown value", async () => {
      const thrown = new Error("Greenhouse is closed");
      const { result } = renderResult(() => Promise.reject(thrown), { id: "tulips" });
      await wait(0);

      expect(result.current).toMatchObject({ state: "failed", data: null, error: thrown });
    });

    it("gives the failed state with what toError makes of the thrown value", async () => {
      const toError = (thrown: unknown) => ({ message: `Could not load: ${(thrown as Error).message}` });
      const { result } = renderResult(() => Promise.reject(new Error("no water")), { id: "tulips", options: { toError } });
      await wait(0);

      expect(result.current).toMatchObject({ state: "failed", error: { message: "Could not load: no water" } });
    });

    it("hands the error to onError once per failed request", async () => {
      const onError = vi.fn();
      const options = { onError, toError: (thrown: unknown) => `failed: ${(thrown as Error).message}` };
      const { rerender, result } = renderResult(() => Promise.reject(new Error("no water")), { id: "tulips", options });
      await wait(0);
      rerender({ id: "tulips", options });
      await wait(0);

      expect(result.current.state).toBe("failed");
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith("failed: no water");
    });

    it("calls onError again for a request of the next key", async () => {
      const onError = vi.fn();
      const { rerender } = renderResult((id) => Promise.reject(new Error(`no water in ${id}`)), { id: "north", options: { onError } });
      await wait(0);
      rerender({ id: "south", options: { onError } });
      await wait(0);

      expect(onError.mock.calls).toEqual([[new Error("no water in north")], [new Error("no water in south")]]);
    });
  });

  describe("keepData", () => {
    it("keeps the last data while another key loads", async () => {
      const next = deferred<string>();
      const { result, rerender } = renderResult((id) => (id === "north" ? Promise.resolve("North bed") : next.promise), {
        id: "north",
        options: { keepData: true },
      });
      await wait(0);

      rerender({ id: "south", options: { keepData: true } });

      expect(result.current).toMatchObject({ state: "loading", data: "North bed" });
    });

    it("keeps the last data after a failure", async () => {
      const frozen = new Error("frozen");
      const { result, rerender } = renderResult((id) => (id === "north" ? Promise.resolve("North bed") : Promise.reject(frozen)), {
        id: "north",
        options: { keepData: true },
      });
      await wait(0);

      rerender({ id: "south", options: { keepData: true } });
      await wait(0);

      expect(result.current).toMatchObject({ state: "failed", data: "North bed", error: frozen });
    });

    it("has no data while another key loads without it", async () => {
      const next = deferred<string>();
      const { result, rerender } = renderResult((id) => (id === "north" ? Promise.resolve("North bed") : next.promise), { id: "north" });
      await wait(0);

      rerender({ id: "south" });

      expect(result.current).toMatchObject({ state: "loading", data: null });
    });

    it("has no data after a failure without it", async () => {
      const frozen = new Error("frozen");
      const { result, rerender } = renderResult((id) => (id === "north" ? Promise.resolve("North bed") : Promise.reject(frozen)), {
        id: "north",
      });
      await wait(0);

      rerender({ id: "south" });
      await wait(0);

      expect(result.current).toMatchObject({ state: "failed", data: null, error: frozen });
    });
  });

  describe("delayMs", () => {
    it("waits before fetching", async () => {
      const fetched: string[] = [];
      const { result } = renderResult(
        (id) => {
          fetched.push(id);
          return Promise.resolve(`Bed ${id}`);
        },
        { id: "north", options: { delayMs: 200 } },
      );

      await wait(199);
      expect(fetched).toEqual([]);
      expect(result.current.state).toBe("loading");
      await wait(1);

      expect(fetched).toEqual(["north"]);
      expect(result.current).toMatchObject({ state: "loaded", data: "Bed north" });
    });

    it("fetches only the last key when the key changes within the delay", async () => {
      const fetched: string[] = [];
      const options = { delayMs: 200 };
      const fetcher = (id: string) => {
        fetched.push(id);
        return Promise.resolve(`Bed ${id}`);
      };
      const { result, rerender } = renderResult(fetcher, { id: "n", options });

      await wait(100);
      rerender({ id: "no", options });
      await wait(100);
      rerender({ id: "north", options });
      await wait(200);

      expect(fetched).toEqual(["north"]);
      expect(result.current).toMatchObject({ state: "loaded", data: "Bed north" });
    });
  });

  describe("reload", () => {
    it("fetches the same key again", async () => {
      let harvest = "Harvest 1";
      const { result } = renderResult(() => Promise.resolve(harvest), { id: "tulips" });
      await wait(0);
      expect(result.current).toMatchObject({ state: "loaded", data: "Harvest 1" });

      harvest = "Harvest 2";
      act(() => result.current.reload());
      await wait(0);

      expect(result.current).toMatchObject({ state: "loaded", data: "Harvest 2" });
    });

    it("shows loading while the reload is pending", async () => {
      const second = deferred<string>();
      let round = 0;
      const { result } = renderResult(() => (++round === 1 ? Promise.resolve("Harvest 1") : second.promise), { id: "tulips" });
      await wait(0);

      act(() => result.current.reload());

      expect(result.current).toMatchObject({ state: "loading", data: null });
      await act(async () => second.resolve("Harvest 2"));
      expect(result.current).toMatchObject({ state: "loaded", data: "Harvest 2" });
    });
  });
});
