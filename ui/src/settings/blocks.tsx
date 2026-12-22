import ChevronRight from "lucide-react/icons/chevron-right";
import { useContext, useId, type ReactNode } from "react";
import { SegmentedControl, type SegmentedControlProps } from "../segmented/SegmentedControl";
import { OpenSettingsContext, useRevealAnchor } from "./reveal";
import { classNames } from "../classNames";

export interface GroupProps {
  /** The heading above the block; a page with one group may leave it out. */
  title?: string;
  description?: ReactNode;
  /** Its id in the page's `rows`, for the search. */
  anchor?: string;
  /** Its rows come from data (accounts, folders, diagnostics), not from the page's `rows`: they carry no
   *  anchors, and the search finds the group. */
  list?: boolean;
  children: ReactNode;
}

/** An inset block of rows under an optional heading. */
export function Group({ title, description, anchor, list, children }: GroupProps) {
  const ref = useRevealAnchor<HTMLElement>(anchor);
  return (
    <section ref={ref} className="settings-group" aria-label={title} data-anchor={anchor} data-list={list || undefined}>
      {title && <h3 className="settings-group__title">{title}</h3>}
      {description && <p className="settings-group__description">{description}</p>}
      <div className="settings-group__card">{children}</div>
    </section>
  );
}

export interface RowProps {
  label: ReactNode;
  description?: ReactNode;
  /** Its id in the page's `rows`, for the search. */
  anchor?: string;
  /** The id of the control the label names. */
  htmlFor?: string;
  /** The control goes below the label instead of beside it. */
  stacked?: boolean;
  /** Indented under the switch above it, which it depends on, without a hairline between them. */
  nested?: boolean;
  /** Drawn before the label. */
  icon?: ReactNode;
  /** Dimmed: it has no effect with the current settings. */
  disabled?: boolean;
  children?: ReactNode;
}

const rowClass = (stacked: boolean | undefined, nested: boolean | undefined) =>
  classNames("settings-row", stacked && "settings-row--stacked", nested && "settings-row--nested");

/** One row of a group: label and description on the left, the control (a value, a button, a field) on the right. */
export function Row({ label, description, anchor, htmlFor, stacked, nested, icon, disabled, children }: RowProps) {
  const ref = useRevealAnchor<HTMLDivElement>(anchor);
  const name = htmlFor ? (
    <label className="settings-row__label" htmlFor={htmlFor}>
      {label}
    </label>
  ) : (
    <div className="settings-row__label">{label}</div>
  );
  return (
    <div ref={ref} className={rowClass(stacked, nested)} data-anchor={anchor} data-disabled={disabled || undefined}>
      <div className="settings-row__text">
        {icon !== undefined ? (
          <div className="settings-row__name">
            <span className="settings-row__icon" aria-hidden="true">
              {icon}
            </span>
            {name}
          </div>
        ) : (
          name
        )}
        {description && <div className="settings-row__description">{description}</div>}
      </div>
      <div className="settings-row__control">{children}</div>
    </div>
  );
}

export interface SwitchInputProps {
  id?: string;
  "aria-label"?: string;
  disabled?: boolean;
  /** A value shown as a switch: it can't be changed, yet stays at full strength and focusable, unlike
   *  `disabled`. */
  readOnly?: boolean;
  checked: boolean;
  onChange: (on: boolean) => void;
}

/** A bare switch for a place that brings its own label (a table cell, a row with two controls). */
export function SwitchInput({ checked, onChange, readOnly, disabled, ...input }: SwitchInputProps) {
  return (
    <input
      {...input}
      className="switch"
      type="checkbox"
      role="switch"
      checked={checked}
      disabled={disabled}
      aria-readonly={readOnly || undefined}
      // React puts a controlled switch back after a click; preventing the click leaves it out of step.
      onChange={(e) => {
        if (!readOnly) onChange(e.target.checked);
      }}
    />
  );
}

export interface SwitchProps {
  label: string;
  description?: ReactNode;
  anchor?: string;
  checked: boolean;
  /** Indented under the switch above it. */
  nested?: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}

/** A row whose control is a switch named by the row's label; its state shows by color only. */
export function Switch({ label, description, anchor, checked, nested, disabled, onChange }: SwitchProps) {
  const id = useId();
  return (
    <Row label={label} description={description} anchor={anchor} htmlFor={id} nested={nested} disabled={disabled}>
      <SwitchInput id={id} checked={checked} disabled={disabled} onChange={onChange} />
    </Row>
  );
}

export type SegmentedRowProps<T extends string> = SegmentedControlProps<T> & { description?: ReactNode; anchor?: string };

/** A row whose control is a segmented control named like the row. */
export function SegmentedRow<T extends string>({ description, anchor, ...control }: SegmentedRowProps<T>) {
  return (
    <Row label={control.label} description={description} anchor={anchor} disabled={control.disabled}>
      <SegmentedControl {...control} />
    </Row>
  );
}

export interface DrillRowProps {
  label: string;
  description?: ReactNode;
  anchor?: string;
  /** The address it opens: `<page id>/<detail id>`. */
  target: string;
}

/** A row that opens a page one level down, marked by a chevron; the window's back button returns. */
export function DrillRow({ label, description, anchor, target }: DrillRowProps) {
  const ref = useRevealAnchor<HTMLButtonElement>(anchor);
  const open = useContext(OpenSettingsContext);
  return (
    <button ref={ref} type="button" className="settings-row settings-row--drill" data-anchor={anchor} onClick={() => open(target)}>
      <span className="settings-row__text">
        <span className="settings-row__label">{label}</span>
        {description && <span className="settings-row__description">{description}</span>}
      </span>
      <ChevronRight className="settings-row__chevron" size={15} aria-hidden="true" />
    </button>
  );
}
