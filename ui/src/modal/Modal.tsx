import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { DataAttributes } from "../attributes";
import { returnFocusIfLost } from "../overlay/focusFallback";
import { isTopOverlay, useOverlay } from "../overlay/overlays";

export interface ModalProps {
  onClose: () => void;
  /** `alertdialog` for a confirmation that interrupts. */
  role?: "dialog" | "alertdialog";
  labelledBy?: string;
  describedBy?: string;
  /** The sheet's name where it has no visible title. */
  label?: string;
  /** `sheet`: padded, for a form or a message. `panel`: the sheet's surface without padding, laid out by its
   *  content (a list with its own header). `bare`: no surface at all, for content that draws its own card. */
  variant?: "sheet" | "panel" | "bare";
  /** Added to the sheet, for a sheet of its own size. */
  className?: string;
  /** A press on the scrim closes it; false for a sheet that must stay until it is answered. Default true. */
  dismissOnScrim?: boolean;
  /** Fading out after it closed (`usePresence`): it takes no keys or presses and the focus has gone back. */
  leaving?: boolean;
  attributes?: DataAttributes;
  children: ReactNode;
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.hidden);
}

/** A field that is recording a key combination takes every key, Escape included. */
const isRecording = (target: EventTarget | null) => target instanceof Element && target.closest("[data-recording]") !== null;

/** A sheet over a scrim: Escape or a press on the scrim closes it, Tab stays inside, and focus returns to the element that opened it.
 *  With several overlays open only the topmost answers Escape: a menu or popover inside the sheet closes
 *  first, and a sheet under another stays. The strip at the top still drags the window. */
export function Modal({ onClose, role = "dialog", labelledBy, describedBy, label, variant = "sheet", className, dismissOnScrim = true, leaving = false, attributes, children }: ModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useOverlay("sheet", sheetRef, !leaving);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Read during the first render: children with autoFocus take focus before any effect runs.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (sheet && !sheet.contains(document.activeElement)) (focusables(sheet)[0] ?? sheet).focus();
    // An action run on close may have focused its own target; keep that.
    return () => returnFocusIfLost(opener, sheet);
  }, [opener]);

  useEffect(() => {
    if (leaving) returnFocusIfLost(opener, sheetRef.current);
  }, [leaving, opener]);

  useEffect(() => {
    // Capture phase, stopped here: the window's own Escape never also runs.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || leaving || isRecording(e.target) || !isTopOverlay(sheetRef.current)) return;
      e.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [leaving]);

  const trapTab = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || !sheetRef.current) return;
    const items = focusables(sheetRef.current);
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === sheetRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div
      className="overlay"
      data-leaving={leaving || undefined}
      inert={leaving}
      onMouseDown={(e) => dismissOnScrim && !leaving && e.target === e.currentTarget && onClose()}
    >
      <div className="overlay__drag" data-tauri-drag-region />
      <div
        {...attributes}
        ref={sheetRef}
        className={["sheet", variant !== "sheet" && `sheet--${variant}`, "scroller", className].filter(Boolean).join(" ")}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-label={label}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
