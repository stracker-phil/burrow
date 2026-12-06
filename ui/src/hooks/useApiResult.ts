import { useCallback, useEffect, useRef, useState } from "react";

export type ApiResult<T, E = unknown> =
  | { state: "loading"; data: T | null; error: null }
  | { state: "loaded"; data: T; error: null }
  | { state: "failed"; data: T | null; error: E };

export interface ApiResultOptions<E = unknown> {
  /** Turns what the fetcher threw into the app's error; kept as thrown without it. */
  toError?: (thrown: unknown) => E;
  /** Called once per failed request of the current key; without it the caller shows `error` in place. */
  onError?: (error: E) => void;
  /** Keep the last loaded data while another key loads or after it failed (`data` of `loading` / `failed`). */
  keepData?: boolean;
  /** Wait this long after the key settles before fetching (debounce). */
  delayMs?: number;
}

type Settled<T, E> = { request: string } & ({ failed: false; data: T } | { failed: true; data: T | null; error: E });

/** Calls the fetcher now; one that throws at once fails like one that rejects. */
async function fetchNow<T>(fetcher: () => Promise<T>): Promise<T> {
  return fetcher();
}

/** Fetches whenever `key` changes, for an app without TanStack Query; `null` fetches nothing and stays
 *  `loading`. The key must name every input of `fetcher`. A reply for a superseded key, or after unmount, is
 *  dropped. `reload` fetches the key again. */
export function useApiResult<T, E = unknown>(
  key: string | null,
  fetcher: () => Promise<T>,
  options: ApiResultOptions<E> = {},
): ApiResult<T, E> & { reload: () => void } {
  const { keepData = false, delayMs = 0 } = options;
  const latest = useRef({ fetcher, options });
  useEffect(() => {
    latest.current = { fetcher, options };
  });
  const [generation, setGeneration] = useState(0);
  const [settled, setSettled] = useState<Settled<T, E> | null>(null);
  const request = key === null ? null : `${generation}\u0000${key}`;

  useEffect(() => {
    if (request === null) return;
    let alive = true;
    const run = () =>
      fetchNow(latest.current.fetcher).then(
        (data) => {
          if (alive) setSettled({ request, data, failed: false });
        },
        (thrown: unknown) => {
          if (!alive) return;
          const { toError, onError } = latest.current.options;
          const error = toError ? toError(thrown) : (thrown as E);
          setSettled((prev) => ({ request, data: prev?.data ?? null, failed: true, error }));
          onError?.(error);
        },
      );
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (delayMs > 0) timer = setTimeout(() => void run(), delayMs);
    else void run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [request, delayMs]);

  const reload = useCallback(() => setGeneration((g) => g + 1), []);
  const kept = keepData ? (settled?.data ?? null) : null;
  if (request === null || settled?.request !== request) return { state: "loading", data: kept, error: null, reload };
  if (settled.failed) return { state: "failed", data: kept, error: settled.error, reload };
  return { state: "loaded", data: settled.data, error: null, reload };
}
