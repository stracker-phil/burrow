import { QueryCache, QueryClient, type DefaultError, type Query } from "@tanstack/react-query";

/** Reports a failed read the way the app does it (a toast and the log); `query.meta?.failure` names what could not load. */
export type ReadErrorHandler = (error: DefaultError, query: Query<unknown, unknown, unknown>) => void;

/** What the app passes to `createQueryClient`. */
export interface QueryClientOptions {
  /** Called for every failed read, also a failed refetch, unless its query has `meta: { quiet: true }`. */
  onError: ReadErrorHandler;
}

/**
 * A window's query client: data changes only when Rust says so (`invalidate`), so nothing retries, goes stale by
 * age or refetches on focus or reconnect, and a failed read is never silent. One per window; tests make a fresh one.
 */
export function createQueryClient({ onError }: QueryClientOptions): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (!query.meta?.quiet) onError(error, query);
      },
    }),
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false },
      mutations: { retry: false },
    },
  });
}
