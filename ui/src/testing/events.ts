import { act } from "react";

type Handler = (payload: never) => void;

/** Rust's events for a test, by name: what `listen` or an `on…` function registers, `emit` fires. */
export interface EventHub<Payloads> {
  /** A generic `listen(event, handler)` as Tauri's; resolves to the unlisten function. */
  listen: <E extends keyof Payloads & string>(event: E, handler: (payload: Payloads[E]) => void) => Promise<() => void>;
  /** An `onSomething(handler)` function bound to one event, for an API with one listener per event. */
  on: <E extends keyof Payloads & string>(event: E) => (handler: (payload: Payloads[E]) => void) => Promise<() => void>;
  /** Calls every handler registered for `event` and not yet unlistened, inside `act`. */
  emit: <E extends keyof Payloads & string>(event: E, payload: Payloads[E]) => void;
  /** How many handlers listen to `event` now. */
  listening: (event: keyof Payloads & string) => number;
}

export function createEventHub<Payloads>(): EventHub<Payloads> {
  const byEvent = new Map<string, Set<Handler>>();

  const listen: EventHub<Payloads>["listen"] = (event, handler) => {
    const set = byEvent.get(event) ?? new Set<Handler>();
    byEvent.set(event, set);
    // A second registration of the same function counts as its own listener.
    const own: Handler = (payload) => handler(payload);
    set.add(own);
    return Promise.resolve(() => void set.delete(own));
  };

  return {
    listen,
    on: (event) => (handler) => listen(event, handler),
    emit: (event, payload) => {
      act(() => {
        for (const handler of [...(byEvent.get(event) ?? [])]) (handler as (p: typeof payload) => void)(payload);
      });
    },
    listening: (event) => byEvent.get(event)?.size ?? 0,
  };
}
