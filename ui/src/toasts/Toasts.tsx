import { useEffect, useRef, useState } from "react";
import AlertTriangle from "lucide-react/icons/triangle-alert";
import CheckCircle2 from "lucide-react/icons/circle-check";
import Info from "lucide-react/icons/info";
import X from "lucide-react/icons/x";
import { useListGlide } from "../motion/motion";
import { useOverlay } from "../overlay/overlays";
import { textsOf } from "../texts";
import { useDocumentVisible } from "../window/useDocumentVisible";
import { dismissToast, useToasts, type Toast } from "./toastStore";

export interface ToastTexts {
  /** The title of every error toast. */
  somethingWrong: string;
  details: string;
  hideDetails: string;
  dismiss: string;
}

const TEXTS: ToastTexts = {
  somethingWrong: "Something went wrong",
  details: "Details",
  hideDetails: "Hide details",
  dismiss: "Dismiss",
};

const AUTO_DISMISS_MS = { success: 2500, info: 4000, error: 8000 };
/** A toast with an action (Undo) stays long enough to reach it. */
const ACTION_DISMISS_MS = 10_000;

/** A shown toast; a `gone` one is dismissed and only keeps its slot while the pointer is over the stack. */
interface Slot {
  toast: Toast;
  gone: boolean;
}

/** `held`: the pointer is over the stack, so the clock of every toast stops. */
function ToastItem({ toast, gone, held, texts }: Slot & { held: boolean; texts: ToastTexts }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay("float", ref, !gone);
  const visible = useDocumentVisible();
  const ttl = toast.action ? (toast.action.ttlMs ?? ACTION_DISMISS_MS) : AUTO_DISMISS_MS[toast.kind];
  const left = useRef(ttl);
  // A repeat (count up) starts the full time again.
  useEffect(() => {
    left.current = ttl;
  }, [toast, ttl]);
  const [details, setDetails] = useState(false);
  const [focused, setFocused] = useState(false);
  // The time runs only while the window shows (an error from the tray or the CLI waits to be seen) and while
  // nobody reads the toast or reaches for it.
  const paused = !visible || held || focused || details;
  useEffect(() => {
    if (gone || paused) return;
    const started = Date.now();
    const timer = setTimeout(() => dismissToast(toast.id), left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - started;
    };
  }, [toast, gone, paused]);
  const Icon = toast.kind === "error" ? AlertTriangle : toast.kind === "success" ? CheckCircle2 : Info;
  const [headline, ...rest] = toast.kind === "error" ? errorLines(toast.message) : [toast.message];
  const role = gone ? undefined : toast.kind === "error" ? "alert" : "status";
  return (
    <div
      ref={ref}
      data-glide={toast.id}
      className={`toast toast--${toast.kind}`}
      role={role}
      aria-hidden={gone || undefined}
      onFocus={() => setFocused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
    >
      {/* Above the message, so opening it moves nothing on the toast's line. */}
      {details && <pre className="toast__details scroller">{rest.join("\n")}</pre>}
      <div className="toast__line">
        <Icon size={16} />
        <span className="toast__text">
          {toast.kind === "error" && (
            <strong className="toast__title">
              {texts.somethingWrong}
              {toast.count > 1 ? ` (×${toast.count})` : ""}
            </strong>
          )}
          {toast.kind !== "error" && toast.count > 1 && <span className="toast__count">×{toast.count} </span>}
          <span>{headline}</span>
          {rest.length > 0 && (
            <>
              {" "}
              {/* Both labels share one cell, so the button keeps its width. */}
              <button className="link-btn toast__toggle" aria-expanded={details} onClick={() => setDetails((d) => !d)}>
                <span className={details ? "toast__toggle-off" : undefined} aria-hidden={details}>
                  {texts.details}
                </span>
                <span className={details ? undefined : "toast__toggle-off"} aria-hidden={!details}>
                  {texts.hideDetails}
                </span>
              </button>
            </>
          )}
        </span>
        {toast.action && (
          <button
            className="link-btn"
            onClick={() => {
              dismissToast(toast.id);
              toast.action?.run();
            }}
          >
            {toast.action.label}
          </button>
        )}
        <button className="icon-btn icon-btn--tiny" aria-label={texts.dismiss} onClick={() => dismissToast(toast.id)}>
          <X size={13} />
        </button>
      </div>
    </div>
  );
}

/** First line is the headline; the raw remainder hides behind "Details". */
function errorLines(message: string): string[] {
  const clean = message.replace(/^Unexpected error:\s*/, "").trim();
  const [first, ...rest] = clean.split(/\n+/);
  const headline = first.length > 160 ? `${first.slice(0, 157)}…` : first;
  const detail = [first.length > 160 ? first : null, ...rest].filter((l): l is string => !!l);
  return [headline, ...detail];
}

/** The toasts in the slots shown before: while the pointer is over the stack, a dismissed one keeps its slot,
 *  so the next toast never slides under the cursor; a new one joins on top. */
function keepSlots(shown: Slot[], toasts: readonly Toast[], hovered: boolean): Slot[] {
  if (!hovered) return toasts.map((toast) => ({ toast, gone: false }));
  const live = new Map(toasts.map((toast) => [toast.id, toast]));
  const kept = shown.map(({ toast }) => ({ toast: live.get(toast.id) ?? toast, gone: !live.has(toast.id) }));
  const known = new Set(shown.map(({ toast }) => toast.id));
  return [...kept, ...toasts.filter((toast) => !known.has(toast.id)).map((toast) => ({ toast, gone: false }))];
}

/** The window's toasts (`toast()`): in a corner, newest on top, so a new toast never moves one under the
 *  cursor; dismissed slots collapse, gliding, once the pointer leaves the stack. A toast's time stands still
 *  while the pointer is over the stack, the focus is in the toast or its details are open. */
export function Toasts({ texts }: { texts?: Partial<ToastTexts> }) {
  const toasts = useToasts();
  const [hovered, setHovered] = useState(false);
  const [seen, setSeen] = useState({ toasts, hovered });
  const [slots, setSlots] = useState<Slot[]>(() => keepSlots([], toasts, false));
  if (seen.toasts !== toasts || seen.hovered !== hovered) {
    setSeen({ toasts, hovered });
    setSlots(keepSlots(slots, toasts, hovered));
  }
  const stack = useRef<HTMLDivElement>(null);
  useListGlide(stack, { anchor: "bottom", whenRowsChange: true, rows: slots });
  const itemTexts = textsOf(TEXTS, texts);
  return (
    <div ref={stack} className="toasts" onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
      {slots.map(({ toast, gone }) => (
        <ToastItem key={toast.id} toast={toast} gone={gone} held={hovered} texts={itemTexts} />
      ))}
    </div>
  );
}
