import type { ReactNode } from "react";
import type { DataAttributes } from "../attributes";
import { onRadioGroupKeyDown } from "../radio/radioKeys";
import { capitalize } from "../texts";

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
  /** For a panel view whose field keeps the keys: a press leaves focus there and the buttons take no Tab stop. */
  keepFocus?: boolean;
  /** On the group; `optionAttributes` go on each option's button. */
  attributes?: DataAttributes;
  optionAttributes?: Partial<Record<T, DataAttributes>>;
}


/** A `radiogroup` of mutually exclusive options; the chosen one is raised. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, labels, titles, disabled, disabledOptions, className, keepFocus = false, attributes, optionAttributes }: SegmentedControlProps<T>) {
  // One tab stop: the chosen option, or the first enabled one while the chosen one is disabled or none is.
  const enabled = options.filter((option) => !disabledOptions?.includes(option));
  const stop = value !== null && enabled.includes(value) ? value : enabled[0];
  return (
    <div {...attributes} className={className ? `segmented ${className}` : "segmented"} role="radiogroup" aria-label={label} onKeyDown={onRadioGroupKeyDown}>
      {options.map((option) => (
        <button
          {...optionAttributes?.[option]}
          key={option}
          type="button"
          role="radio"
          className="segmented__btn"
          aria-checked={value === option}
          title={titles?.[option]}
          disabled={disabled || disabledOptions?.includes(option)}
          tabIndex={keepFocus || option !== stop ? -1 : 0}
          onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
          onClick={() => onChange(option)}
        >
          {labels?.[option] ?? capitalize(option)}
        </button>
      ))}
    </div>
  );
}
