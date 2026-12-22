import { useEffect, useRef } from "react";
import { useOverlays, type Overlay } from "../overlay/overlays";

export type UsageLaunchHow = "dock" | "menu" | "cli" | "login";
export type UsageWindowAction = "open" | "focus" | "close";
export type UsageVia = "key" | "menu" | "palette" | "button" | "context" | "tray" | "cli" | "link" | "mcp" | "notification";
export type UsageOverlayAction = "open" | "close";
/** One event of the usage log (catalog `usage-log`), as `burrow_core::usage::UsageEvent` serializes it. */
export type UsageEvent =
  | { event: "launch"; how: UsageLaunchHow }
  | { event: "quit" }
  | { event: "window"; name: string; action: UsageWindowAction }
  | { event: "view"; route: string }
  | { event: "command"; id: string; via: UsageVia }
  | { event: "overlay"; kind: string; action: UsageOverlayAction }
  | { event: "error"; kind: string };

let recorder: ((event: UsageEvent) => unknown) | null = null;

/** Where the command running now came from; `null` while the app's Rust side recorded it already. */
let currentVia: UsageVia | null = "key";

/** Sets what hands an event to the app's Rust side (its `usage_record` command); null records nothing. */
export function setUsageRecorder(record: ((event: UsageEvent) => unknown) | null) {
  recorder = record;
}

/** Records one event; a failing recorder never reaches the page. */
export function recordUsage(event: UsageEvent) {
  try {
    void Promise.resolve(recorder?.(event)).catch(() => {});
  } catch {
    // The log is never worth a failure the owner sees.
  }
}

/** Runs `run` with the commands it records synchronously coming from `via`; `null` records none. */
export function runVia<T>(via: UsageVia | null, run: () => T): T {
  const before = currentVia;
  currentVia = via;
  try {
    return run();
  } finally {
    currentVia = before;
  }
}

/** Records a command by id from where it was started; outside `runVia`, the owner pressed its key. */
export function recordCommand(id: string) {
  if (currentVia) recordUsage({ event: "command", id, via: currentVia });
}

/** The command, recording itself each time it runs (`recordCommand`): wrap the list an app registers,
 *  `registerPageCommands(commands.map(recorded))`, so a new command needs no code of its own. */
export function recorded<C extends { id: string; run: () => void | Promise<void> }>(command: C): C {
  return {
    ...command,
    run: () => {
      recordCommand(command.id);
      return command.run();
    },
  };
}

/** Records the kind of page shown (`list/board`) each time it changes; null records nothing. */
export function useRecordedView(route: string | null) {
  // StrictMode runs the effect twice on mount; the ref survives that, so one view is one record.
  const recorded = useRef<string | null>(null);
  useEffect(() => {
    if (recorded.current === route) return;
    recorded.current = route;
    if (route) recordUsage({ event: "view", route });
  }, [route]);
}

/** Records sheets and popovers (menus included) opening and closing, once per window; tooltips and toasts don't count. */
export function useRecordedOverlays() {
  const overlays = useOverlays();
  const before = useRef<readonly Overlay[]>([]);
  useEffect(() => {
    const shown = overlays.filter((o) => o.kind !== "float");
    for (const o of shown) if (!before.current.includes(o)) recordUsage({ event: "overlay", kind: o.kind, action: "open" });
    for (const o of before.current) if (!shown.includes(o)) recordUsage({ event: "overlay", kind: o.kind, action: "close" });
    before.current = shown;
  }, [overlays]);
}
