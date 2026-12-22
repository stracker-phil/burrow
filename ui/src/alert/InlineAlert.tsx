import CircleAlert from "lucide-react/icons/circle-alert";
import type { ReactNode } from "react";

export interface InlineAlertProps {
  /** What failed: "Couldn't load this week." */
  title: string;
  /** Why, or what to try. */
  children?: ReactNode;
  /** A button after the text that tries again. */
  action?: { label: string; run: () => void };
  className?: string;
}

/** A view or page that failed to load, in its place: an icon, what failed and an optional retry button. */
export function InlineAlert({ title, children, action, className }: InlineAlertProps) {
  return (
    <div className={className ? `inline-alert ${className}` : "inline-alert"} role="alert">
      <CircleAlert className="inline-alert__icon" size="1.1em" aria-hidden="true" />
      <div className="inline-alert__text">
        <p className="inline-alert__title">{title}</p>
        {children && <div className="inline-alert__detail">{children}</div>}
      </div>
      {action && (
        <button type="button" className="btn" onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
  );
}
