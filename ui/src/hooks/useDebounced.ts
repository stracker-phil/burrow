import { useEffect, useRef, useState } from "react";

export interface DebounceOptions {
  /** The longest a change waits, counted from the first one not settled yet, so steady typing still sends. */
  maxWaitMs?: number;
}

/** `value` once it has stayed the same for `ms` (a search text before it is sent), see `maxWaitMs`. Compared by
 *  its JSON, so a new object with the same content restarts nothing; the value must be plain data. */
/** How long to wait now: `ms`, cut short where the max wait since `waitingSince` runs out first. */
function remainingWait(ms: number, maxWaitMs: number | undefined, waitingSince: number, now: number): number {
  if (maxWaitMs === undefined) return ms;
  return Math.min(ms, Math.max(0, waitingSince + maxWaitMs - now));
}

export function useDebounced<T>(value: T, ms: number, { maxWaitMs }: DebounceOptions = {}): T {
  const [settled, setSettled] = useState(value);
  const latest = useRef(value);
  const waitingSince = useRef<number | null>(null);
  useEffect(() => {
    latest.current = value;
  });
  const content = JSON.stringify(value);
  useEffect(() => {
    const now = Date.now();
    waitingSince.current ??= now;
    const timer = setTimeout(() => {
      waitingSince.current = null;
      setSettled(latest.current);
    }, remainingWait(ms, maxWaitMs, waitingSince.current, now));
    return () => clearTimeout(timer);
  }, [content, ms, maxWaitMs]);
  return settled;
}
