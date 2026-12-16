import type { ReactNode } from "react";
import type { DataAttributes } from "../attributes";
import { classNames } from "../classNames";
import { DRAG_REGION } from "./parts";

export interface PanelPromptProps {
  children: ReactNode;
  className?: string;
  attributes?: DataAttributes;
}

/** The small question above a panel view ("What are you working on?"); dragging it moves the window. */
export function PanelPrompt({ children, className, attributes }: PanelPromptProps) {
  return (
    <div {...attributes} {...DRAG_REGION} className={classNames("panel__prompt", className)}>
      {children}
    </div>
  );
}
