import { useEffect, useRef } from "react";

/** What an event subscription resolves to (Tauri's `listen`, an app's `api.onSomething`). */
export type Subscription = Promise<() => void>;

/** Ends a subscription, also one still being set up; a failed one is ignored. */
export function unlisten(subscription: Subscription): void {
  void subscription.then((stop) => stop()).catch(() => {});
}

/** Listens while mounted: `subscribe(handler)` once (again only when `subscribe` changes), always calling the
 *  latest `handler`, and ends the subscription on unmount even while it is still being set up, so no event
 *  reaches an unmounted part. A subscription that fails to start is ignored. */
export function useListen<T>(subscribe: (handler: (payload: T) => void) => Subscription, handler: (payload: T) => void): void {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    let live = true;
    const subscription = subscribe((payload) => {
      if (live) latest.current(payload);
    });
    subscription.catch(() => {});
    return () => {
      live = false;
      unlisten(subscription);
    };
  }, [subscribe]);
}
