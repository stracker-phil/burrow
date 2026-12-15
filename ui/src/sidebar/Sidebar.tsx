import type { ReactNode } from "react";
import type { DataAttributes } from "../attributes";
import { textsOf } from "../texts";

export interface SidebarTexts {
  /** The sidebar's accessible name. */
  label: string;
}

const TEXTS: SidebarTexts = { label: "Sidebar" };

export interface SidebarProps {
  /** Fixed above the scrolling part: a search button, a mode switch. */
  header?: ReactNode;
  /** The app's rows; they scroll. */
  children: ReactNode;
  /** Fixed at the foot under a hairline: the Settings button, a profile or status. */
  footer?: ReactNode;
  /** False for a sidebar under a toolbar, which drags the window instead: no strip on top. */
  strip?: boolean;
  /** False when the children lay out their own scrollers (a fixed head per panel): the body only fills the
   *  space between header and foot. */
  scroll?: boolean;
  className?: string;
  attributes?: DataAttributes;
  texts?: Partial<SidebarTexts>;
}

/** The shell of a main window's sidebar: the strip beside the window buttons that drags the window, an
 *  optional header, the scrolling body and an optional foot. Its width, fill and rows are the app's. */
export function Sidebar({ header, children, footer, strip = true, scroll = true, className, attributes, texts }: SidebarProps) {
  const { label } = textsOf(TEXTS, texts);
  return (
    <aside {...attributes} className={className ? `sidebar ${className}` : "sidebar"} aria-label={label}>
      {strip && <div className="sidebar__strip" data-tauri-drag-region />}
      {header !== undefined && <div className="sidebar__header">{header}</div>}
      <div className={scroll ? "sidebar__body scroller" : "sidebar__body sidebar__body--fixed"}>{children}</div>
      {footer !== undefined && <footer className="sidebar__footer">{footer}</footer>}
    </aside>
  );
}
