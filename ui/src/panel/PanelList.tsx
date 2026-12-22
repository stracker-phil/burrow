import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { classNames } from "../classNames";

export type PanelListProps = ComponentProps<"ul"> & {
  /** The selected row's background for this list (a token, `var(--context-tint)`); the palette's highlight
   *  otherwise. */
  highlight?: string;
};

/** The rows of a panel view as a listbox, drawn as the palette's; the view moves the highlight from its field
 *  (`useFieldListKeys`). */
export function PanelList({ highlight, className, style, ...list }: PanelListProps) {
  const withHighlight = highlight ? ({ ...style, "--palette-highlight": highlight } as CSSProperties) : style;
  return <ul role="listbox" {...list} style={withHighlight} className={classNames("palette__list", "panel__list", "scroller", className)} />;
}

export type PanelOptionProps = ComponentProps<"li"> & {
  /** The highlighted row. */
  selected: boolean;
  /** Before the text: an icon. A row that passes it, even `null`, keeps the slot, so every row of a list that
   *  has one lines up. */
  lead?: ReactNode;
  /** The lead in secondary text (a status) instead of muted. */
  leadTone?: "muted" | "secondary";
  /** A key column before the lead ("⌘1"); an empty string keeps the column without a key. */
  keys?: string;
  /** A key column for one character ("1"). */
  narrowKeys?: boolean;
  /** A press leaves the keyboard where it is (the view's field); on by default. */
  keepFocus?: boolean;
};

/** A row of a `PanelList`: one line of the palette's height; the children are its text and what follows it. */
export function PanelOption({ selected, lead, leadTone = "muted", keys, narrowKeys, keepFocus = true, className, onMouseDown, children, ...row }: PanelOptionProps) {
  return (
    <li
      role="option"
      aria-selected={selected}
      {...row}
      className={classNames("palette__row", className)}
      onMouseDown={(e) => {
        if (keepFocus) e.preventDefault();
        onMouseDown?.(e);
      }}
    >
      {keys !== undefined && <span className={classNames("panel__keys", narrowKeys && "panel__keys--narrow")}>{keys}</span>}
      {lead !== undefined && (
        <span className="palette__lead panel__lead" data-tone={leadTone}>
          {lead}
        </span>
      )}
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
