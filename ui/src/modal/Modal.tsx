import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { DataAttributes } from "../attributes";
import { classNames } from "../classNames";
import { useDismiss } from "../overlay/useDismiss";
import { useTabTrap } from "../panel/useTabTrap";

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
  /** A press on the scrim closes it, for a sheet that only shows something. Default false: a sheet closes by
   *  its buttons or Escape. */
  dismissOnScrim?: boolean;
  /** Fading out after it closed (`usePresence`): it takes no keys or presses and the focus has gone back. */
  leaving?: boolean;
  attributes?: DataAttributes;
  children: ReactNode;
}

/** A sheet over a scrim: Escape closes it, Tab stays inside, and focus returns to the element that opened it.
 *  It is modal: a press on the scrim does nothing unless `dismissOnScrim` asks for it. With several overlays
 *  open only the topmost answers Escape and presses: a menu or popover inside the sheet closes first, and a
 *  sheet under another stays. The strip at the top still drags the window. */
export function Modal({ onClose, role = "dialog", labelledBy, describedBy, label, variant = "sheet", className, dismissOnScrim = false, leaving = false, attributes, children }: ModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  useDismiss(sheetRef, {
    kind: "sheet",
    leaving,
    focusIn: true,
    escape: onClose,
    outside: (event) => {
      if (event.target !== scrimRef.current) return;
      // The focus stays in the sheet, so Tab and Return still act there.
      event.preventDefault();
      if (dismissOnScrim) onClose();
    },
  });
  useTabTrap(sheetRef);

  return createPortal(
    <div ref={scrimRef} className="overlay" data-leaving={leaving || undefined} inert={leaving}>
      <div className="overlay__drag" data-tauri-drag-region />
      <div
        {...attributes}
        ref={sheetRef}
        className={classNames("sheet", variant !== "sheet" && `sheet--${variant}`, "scroller", className)}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-label={label}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
