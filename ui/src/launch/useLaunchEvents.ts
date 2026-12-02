import { useEffect, useRef } from "react";

export interface LaunchEventsOptions<E> {
  /** Subscribes to the app's launch event and resolves to the function that stops it (Tauri's `listen`). */
  listen: (handler: (event: E) => void) => Promise<() => void>;
  /** Tells Rust the page listens, so it hands over what it held (`LaunchQueue::listen` behind a command). */
  ready: () => Promise<unknown>;
  /** Acts on one event; the next waits until it has finished. */
  handle: (event: E) => void | Promise<void>;
  /** A failed `listen`, `ready` or `handle`. */
  onError: (error: unknown) => void;
}

/** Receives what a launch, a second launch or a deep link asks of the page, in order and none twice: it listens
 *  first and only then asks Rust for the held events, so nothing sent in between is lost. A mount that is
 *  already cleaned up (React's StrictMode) neither handles events nor asks for them. Mount it once, in the main
 *  window; Rust holds the queue again whenever the page loads (`LaunchQueue::hold` from `on_page_load`). */
export function useLaunchEvents<E>(options: LaunchEventsOptions<E>) {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    let mounted = true;
    let handled = Promise.resolve();
    const onError = (error: unknown) => latest.current.onError(error);
    const onEvent = (event: E) => {
      if (!mounted) return;
      handled = handled.then(() => latest.current.handle(event)).catch(onError);
    };
    const listening = latest.current.listen(onEvent);
    listening.then(() => (mounted ? latest.current.ready() : undefined)).catch(onError);
    return () => {
      mounted = false;
      void listening.then((stop) => stop()).catch(() => undefined);
    };
  }, []);
}
