import type { ReactNode } from "react";
import type { DataAttributes } from "../attributes";
import { KeycapList } from "../keys/KeyCaps";
import { DRAG_REGION } from "./parts";

export interface PanelHint {
  /** One cap per key: `["⌘", "L"]`, `["↑", "↓"]`, `["esc"]`. */
  keys: string[];
  label: string;
  /** Makes the hint a button that does what its keys do; a press leaves the keyboard where it is. */
  onClick?: () => void;
  /** Applies to a hint with `onClick`. */
  disabled?: boolean;
}

export function PanelHintItem({ keys, label, onClick, disabled }: PanelHint) {
  const content = (
    <>
      <KeycapList caps={keys} />
      <span>{label}</span>
    </>
  );
  if (!onClick) return <span className="panel__hint">{content}</span>;
  return (
    <button type="button" tabIndex={-1} className="panel__hint" aria-label={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {content}
    </button>
  );
}

export interface PanelFooterProps {
  /** At the end, in order. */
  hints?: PanelHint[];
  /** At the start: what the view is doing ("Saved"). */
  status?: ReactNode;
  /** In place of the status, in the error color. */
  error?: string | null;
  /** Between the status and the hints (a palette's prefix buttons). */
  children?: ReactNode;
  attributes?: DataAttributes;
}

/** A panel view's bottom bar, drawn as the palette's footer; dragging it moves the window. */
export function PanelFooter({ hints = [], status, error, children, attributes }: PanelFooterProps) {
  return (
    <div {...attributes} {...DRAG_REGION} className="palette__footer">
      {/* Mounted while empty too: a live region only announces changes it was there for. */}
      <div className="panel__status" role="status" aria-live={error ? "assertive" : "polite"} data-tone={error ? "error" : undefined}>
        {error || status}
      </div>
      {children}
      {hints.map((hint, at) => (
        <PanelHintItem key={at} {...hint} />
      ))}
    </div>
  );
}
