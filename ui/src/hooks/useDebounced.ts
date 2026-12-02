import { useEffect, useRef, useState } from "react";

/** `value` once it has stayed the same for `ms` (a search text before it is sent). Compared by its JSON, so a
 *  new object with the same content restarts nothing; the value must be plain data. */
export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  const content = JSON.stringify(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(latest.current), ms);
    return () => clearTimeout(timer);
  }, [content, ms]);
  return settled;
}
