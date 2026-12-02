import { hashKey, partialMatchKey, type Query, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { isDocumentVisible } from "../window/documentVisible";

/** The query keys each event of the app makes stale; an event without an entry changes no read. */
export type Invalidations<E extends string = string> = Partial<Record<E, readonly QueryKey[]>>;

const rerunQueued = new WeakSet<Query>();

/** A read already running may have taken its rows before the change: it runs once more when it has settled. */
function rerunAfter(client: QueryClient, query: Query) {
  if (rerunQueued.has(query)) return;
  rerunQueued.add(query);
  const cache = client.getQueryCache();
  const stop = cache.subscribe((event) => {
    if (event.query !== query) return;
    const gone = event.type === "removed";
    if (!gone && query.state.fetchStatus === "fetching") return;
    stop();
    rerunQueued.delete(query);
    // The cache is still handing out the settled read; the rerun starts once it is done.
    if (!gone) queueMicrotask(() => invalidateWhere(client, (candidate) => candidate === query));
  });
}

function invalidateWhere(client: QueryClient, predicate: (query: Query) => boolean) {
  const running = client.getQueryCache().findAll({ predicate, fetchStatus: "fetching" });
  const refetchType = isDocumentVisible() ? "active" : "none";
  void client.invalidateQueries({ predicate, refetchType }, { cancelRefetch: false });
  running.forEach((query) => rerunAfter(client, query));
}

const isPlain = (part: unknown) => part === null || typeof part !== "object";

/** Whether a query falls under one of `keys`, as `partialMatchKey` decides. Keys of plain values are looked up
 *  by the hash of each prefix of the query's key, so a large cache costs one pass, not one per key; a key with
 *  an object part, which matches partially, is compared as before. */
function underKeys(keys: readonly QueryKey[]): (query: Query) => boolean {
  const plain = new Set<string>();
  const partial: QueryKey[] = [];
  for (const key of keys) {
    if (key.every(isPlain)) plain.add(hashKey(key));
    else partial.push(key);
  }
  return (query) => {
    const queryKey = query.queryKey;
    for (let length = 0; length <= queryKey.length; length += 1) {
      if (plain.has(hashKey(queryKey.slice(0, length)))) return true;
    }
    return partial.some((key) => partialMatchKey(queryKey, key));
  };
}

/**
 * Marks every query under one of `keys` stale and refetches the shown ones, for a change event from Rust. A read
 * already running is not restarted but runs once more after it, so a burst of events costs one more read, not one
 * per event. A hidden window reads nothing: `catchUpOnShow` reads what went stale once it shows.
 */
export function invalidate(client: QueryClient, keys: readonly QueryKey[]): void {
  if (keys.length === 0) return;
  invalidateWhere(client, underKeys(keys));
}

/** Invalidates what `table` lists for `event`; the app's event listener calls it for each event it subscribes to. */
export function invalidateEvent<E extends string>(client: QueryClient, table: Invalidations<E>, event: E): void {
  invalidate(client, table[event] ?? []);
}

/**
 * Refetches the shown queries that went stale while the window was hidden, each time it shows again; mount it once
 * per window beside the event listener. Returns the function that stops it.
 */
export function catchUpOnShow(client: QueryClient): () => void {
  const catchUp = () => {
    if (!isDocumentVisible()) return;
    void client.refetchQueries({ type: "active", predicate: (query) => query.state.isInvalidated }, { cancelRefetch: false });
  };
  document.addEventListener("visibilitychange", catchUp);
  return () => document.removeEventListener("visibilitychange", catchUp);
}
