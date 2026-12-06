import type { ReactNode } from "react";
import type { DataAttributes } from "../attributes";

export interface SegmentedControlProps<T extends string> {
  label: string;
  options: readonly T[];
  /** `null` presses none. */
  value: T | null;
  onChange: (value: T) => void;
  /** What a button reads; the capitalized option without one. */
  labels?: Partial<Record<T, ReactNode>>;
  /** A button's tooltip. */
  titles?: Partial<Record<T, string>>;
  disabled?: boolean;
  /** Options greyed out on their own (an app that is not installed); they keep their slot. */
  disabledOptions?: readonly T[];
  className?: string;
  /** On the group; `optionAttributes` go on each option's button. */
  attributes?: DataAttributes;
  optionAttributes?: Partial<Record<T, DataAttributes>>;
}

const capitalize = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/** A row of mutually exclusive buttons; the pressed one is raised. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, labels, titles, disabled, disabledOptions, className, attributes, optionAttributes }: SegmentedControlProps<T>) {
  return (
    <div {...attributes} className={className ? `segmented ${className}` : "segmented"} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          {...optionAttributes?.[option]}
          key={option}
          type="button"
          className="segmented__btn"
          aria-pressed={value === option}
          title={titles?.[option]}
          disabled={disabled || disabledOptions?.includes(option)}
          onClick={() => onChange(option)}
        >
          {labels?.[option] ?? capitalize(option)}
        </button>
      ))}
    </div>
  );
}
