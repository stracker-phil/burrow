import type { ComponentProps, ReactNode } from "react";
import { join } from "./parts";

/** The rows of a panel view as a listbox, drawn as the palette's; the view moves the highlight itself
 *  (`useListKeys`). */
export function PanelList({ className, ...list }: ComponentProps<"ul">) {
  return <ul role="listbox" {...list} className={join("palette__list", "panel__list", "scroller", className)} />;
}

export type PanelOptionProps = ComponentProps<"li"> & {
  /** The highlighted row. */
  selected: boolean;
  /** Before the text: an icon, or a key column ("⌘1"). A row that passes it, even `null`, keeps the slot, so
   *  every row of a list that has one lines up. */
  lead?: ReactNode;
  /** A press leaves the keyboard where it is (the view's field); on by default. */
  keepFocus?: boolean;
};

/** A row of a `PanelList`: one line of the palette's height; the children are its text and what follows it. */
export function PanelOption({ selected, lead, keepFocus = true, className, onMouseDown, children, ...row }: PanelOptionProps) {
  return (
    <li
      role="option"
      aria-selected={selected}
      {...row}
      className={join("palette__row", className)}
      onMouseDown={(e) => {
        if (keepFocus) e.preventDefault();
        onMouseDown?.(e);
      }}
    >
      {lead !== undefined && <span className="palette__lead panel__lead">{lead}</span>}
      {children}
    </li>
  );
}

/** A group's caption inside a `PanelList`. */
export function PanelCaption({ children }: { children: ReactNode }) {
  return (
    <li role="presentation" className="palette__caption">
      {children}
    </li>
  );
}
