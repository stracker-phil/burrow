import ChevronDown from "lucide-react/icons/chevron-down";
import { useId, useRef, type ReactNode } from "react";
import type { DataAttributes } from "../attributes";
import { useHeightGlide } from "../motion/motion";

export interface DisclosureProps {
  title: string;
  /** Whether the body shows; the app holds it (and remembers it, where it should). */
  open: boolean;
  onToggle: (open: boolean) => void;
  children: ReactNode;
  /** At the head's end, outside the toggle: a count, an add button. */
  aside?: ReactNode;
  attributes?: DataAttributes;
}

/** A titled section whose body folds: the head is one button (`aria-expanded`), the chevron turns and the
 *  section glides to its new height. Controlled; persistence stays the app's. */
export function Disclosure({ title, open, onToggle, children, aside, attributes }: DisclosureProps) {
  const body = useId();
  const glide = useRef<HTMLDivElement>(null);
  useHeightGlide(glide, open);
  return (
    <div ref={glide} {...attributes}>
      <section className="disclosure" aria-label={title}>
        <div className="disclosure__head">
          <button type="button" className="disclosure__toggle" aria-expanded={open} aria-controls={body} onClick={() => onToggle(!open)}>
            <ChevronDown size={14} className="disclosure__chevron" aria-hidden="true" />
            <span className="disclosure__title">{title}</span>
          </button>
          {aside}
        </div>
        <div id={body} className="disclosure__body" hidden={!open}>
          {open && children}
        </div>
      </section>
    </div>
  );
}
