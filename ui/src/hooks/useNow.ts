import { useEffect, useState } from "react";
import { useDocumentVisible } from "../window/useDocumentVisible";

/** The current time in ms, renewed every `tickMs` while `live` and the window shows, and at once when it
 *  shows again: a relative time ("5 min ago") or a running timer that stays current without ticking hidden. */
export function useNow(tickMs = 30_000, live = true): number {
  const [now, setNow] = useState(() => Date.now());
  const visible = useDocumentVisible();
  useEffect(() => {
    if (!live || !visible) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), tickMs);
    return () => clearInterval(timer);
  }, [live, visible, tickMs]);
  return now;
}
