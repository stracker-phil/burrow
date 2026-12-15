import type { ReactNode } from "react";
import type { DataAttributes } from "../attributes";
import { DRAG_REGION, join } from "./parts";

export interface PanelPromptProps {
  children: ReactNode;
  className?: string;
  attributes?: DataAttributes;
}

/** The small question above a panel view ("What are you working on?"); dragging it moves the window. */
export function PanelPrompt({ children, className, attributes }: PanelPromptProps) {
  return (
    <div {...attributes} {...DRAG_REGION} className={join("panel__prompt", className)}>
      {children}
    </div>
  );
}
