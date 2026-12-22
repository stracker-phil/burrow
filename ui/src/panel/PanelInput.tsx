import Search from "lucide-react/icons/search";
import type { ComponentProps, ReactNode } from "react";
import type { DataAttributes } from "../attributes";

export type PanelInputProps = ComponentProps<"input"> & {
  /** Before the field; the palette's magnifier without one. */
  icon?: ReactNode;
  /** Between the icon and the field: a prompt, scope chips, a picker. */
  leading?: ReactNode;
  /** On the row; the input's own props go on the field. */
  attributes?: DataAttributes;
};

/** A panel view's field row, drawn as the palette's: it takes the keyboard when it mounts unless `autoFocus`
 *  is turned off, so a view mounted fresh for each opening starts in its field. */
export function PanelInput({ icon, leading, attributes, autoFocus = true, ...input }: PanelInputProps) {
  return (
    <div {...attributes} className="palette__input">
      {icon ?? <Search className="palette__glass" size="1.06em" strokeWidth={2} aria-hidden="true" />}
      {leading}
      <input autoFocus={autoFocus} autoComplete="off" autoCorrect="off" spellCheck={false} {...input} />
    </div>
  );
}
