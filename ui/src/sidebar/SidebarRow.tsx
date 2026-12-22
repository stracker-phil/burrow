import type { MouseEvent, ReactNode } from "react";
import type { DataAttributes } from "../attributes";

export interface SidebarRowProps {
  label: string;
  /** A leading icon (`lucide-react` at 14). */
  icon?: ReactNode;
  /** At the row's end: a count, a key cap. A number shows as a count pill that keeps its size when selected. */
  trailing?: ReactNode;
  /** The row whose view shows: marked `aria-current="page"` and filled. */
  selected?: boolean;
  /** Faint while there is nothing in it (a source that is off); still selectable. */
  dimmed?: boolean;
  onSelect: () => void;
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void;
  /** The tooltip; the label in full when it is cut off. */
  title?: string;
  attributes?: DataAttributes;
}

/** One row of a sidebar: icon, ellipsized label, trailing count or key cap. The selected row is the one place
 *  the family marks the current view, `aria-current="page"`, so assistive tech and automation read it alike. */
export function SidebarRow({ label, icon, trailing, selected = false, dimmed = false, onSelect, onContextMenu, title, attributes }: SidebarRowProps) {
  return (
    <button
      {...attributes}
      type="button"
      className="sidebar-row"
      aria-current={selected ? "page" : undefined}
      data-dimmed={dimmed || undefined}
      title={title}
      onClick={onSelect}
      onContextMenu={onContextMenu}
    >
      {icon !== undefined && (
        <span className="sidebar-row__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="sidebar-row__label">{label}</span>
      {typeof trailing === "number" ? <span className="sidebar-row__count">{trailing}</span> : trailing}
    </button>
  );
}

export interface SidebarSectionProps {
  /** The caption above the rows; also the group's accessible name. */
  title: string;
  children: ReactNode;
  /** Beside the caption: an add button. */
  action?: ReactNode;
}

/** A titled group of sidebar rows. */
export function SidebarSection({ title, children, action }: SidebarSectionProps) {
  return (
    <div className="sidebar-section" role="group" aria-label={title}>
      <div className="sidebar-section__head">
        <span className="sidebar-section__title">{title}</span>
        {action}
      </div>
      {children}
    </div>
  );
}
