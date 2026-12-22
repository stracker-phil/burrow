import type { ReactNode } from "react";

export interface EmptyStateProps {
  title: string;
  /** One line on what goes here or how to start. */
  text?: string;
  /** A large icon above the title (`lucide-react` at 32). */
  icon?: ReactNode;
  /** The one action that fills it ("New Recipe"). */
  children?: ReactNode;
}

/** A view or list with nothing to show yet, centered in its place; `InlineAlert` is its twin for one that
 *  failed to load. */
export function EmptyState({ title, text, icon, children }: EmptyStateProps) {
  return (
    <div className="empty-state">
      {icon !== undefined && (
        <span className="empty-state__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <p className="empty-state__title">{title}</p>
      {text && <p className="empty-state__text">{text}</p>}
      {children !== undefined && <div className="empty-state__actions">{children}</div>}
    </div>
  );
}
