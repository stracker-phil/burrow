import { useId, type ReactNode } from "react";
import { textsOf } from "../texts";
import { Row } from "./blocks";
import { useDraft, type FieldCommit } from "./useDraft";
import { classNames } from "../classNames";

export interface FieldTexts {
  /** The message for a number that is not whole or outside its range. */
  range: (min: number, max: number) => string;
  /** The message for a number that is not whole, in a field without both ends (the app checks the rest). */
  whole: string;
}

const TEXTS: FieldTexts = { range: (min, max) => `Enter a whole number from ${min} to ${max}.`, whole: "Enter a whole number." };

export interface DraftFieldProps {
  /** The saved value. */
  value: string;
  /** Called on blur or Return with a changed draft; a returned message refuses it. */
  onCommit: FieldCommit<string>;
  /** For a `<label htmlFor>` naming it. */
  id?: string;
  "aria-label"?: string;
  /** Added to the field's wrapper (`settings-field`), for a field placed outside a settings row; to the input
   *  itself with `bare`. */
  className?: string;
  placeholder?: string;
  /** An empty draft is not saved: the saved value comes back. */
  required?: boolean;
  /** Room for a URL or a command. */
  wide?: boolean;
  /** Machine text: a path, a key, a command. */
  mono?: boolean;
  /** A unit after the field. */
  suffix?: string;
  /** `time` is a time of day as `HH:MM`, `date` a day as `YYYY-MM-DD`; empty for none. `number` is a whole
   *  number from `min` to `max` (each optional); a value outside it is refused with the range below it. */
  type?: "text" | "time" | "date" | "number";
  min?: number;
  max?: number;
  disabled?: boolean;
  /** Only the input, its suffix and its message, without the wrapper: for a field inside a line of its own. */
  bare?: boolean;
  texts?: Partial<FieldTexts>;
}

interface NumberRange {
  min?: number;
  max?: number;
  message: string;
}

const inRange = (draft: string, { min = -Infinity, max = Infinity }: NumberRange) => {
  const number = Number(draft);
  return draft.trim() !== "" && Number.isInteger(number) && number >= min && number <= max;
};

const sameNumber = (draft: string, saved: string) => draft.trim() !== "" && Number(draft) === Number(saved);

const rangeMessage = (text: FieldTexts, min?: number, max?: number) => (min !== undefined && max !== undefined ? text.range(min, max) : text.whole);

function Field({ value, onCommit, id, className: extraClass, placeholder, required, wide, mono, suffix, type = "text", min, max, disabled, bare, texts, ...input }: DraftFieldProps) {
  const range: NumberRange | undefined = type === "number" ? { min, max, message: rangeMessage(textsOf(TEXTS, texts), min, max) } : undefined;
  const errorId = useId();
  const draft = useDraft({
    value,
    onCommit,
    required: required || !!range,
    commitSteps: !!range,
    check: range && ((text) => (inRange(text, range) ? null : range.message)),
    same: range && sameNumber,
  });
  const className = classNames(
    "input",
    "settings-field__input",
    range && "settings-field__input--number",
    type === "time" && "settings-field__input--time",
    type === "date" && "settings-field__input--date",
    wide && "settings-field__input--wide",
    mono && "input--mono",
    bare && extraClass,
  );
  const field = (
    <>
      <input
        {...input}
        id={id}
        className={className}
        type={range ? "number" : type}
        min={range?.min}
        max={range?.max}
        placeholder={placeholder}
        spellCheck={false}
        disabled={disabled}
        aria-invalid={draft.error ? true : undefined}
        aria-describedby={draft.error ? errorId : undefined}
        value={draft.text}
        onChange={draft.onChange}
        onBlur={draft.onBlur}
        onKeyDown={draft.onKeyDown}
      />
      {suffix && <span className="settings-field__suffix">{suffix}</span>}
    </>
  );
  const error = draft.error && (
    <span id={errorId} className="settings-field__error" role="alert">
      {draft.error}
    </span>
  );
  if (bare) {
    return (
      <>
        {field}
        {error}
      </>
    );
  }
  return (
    <span className={extraClass ? `settings-field ${extraClass}` : "settings-field"}>
      <span className="settings-field__line">{field}</span>
      {error}
    </span>
  );
}

/** A text field that holds a draft and commits it on blur or Return. A value the app refuses stays in the
 *  field with the app's message below it; Escape brings the saved value back; a saved value that changes
 *  elsewhere shows unless a draft is being typed. */
export function DraftField(props: DraftFieldProps) {
  return <Field {...props} />;
}

interface FieldRowProps {
  label: string;
  description?: ReactNode;
  /** Its id in the page's `rows`, for the search. */
  anchor?: string;
  /** The field goes below the label instead of beside it. */
  stacked?: boolean;
  /** Indented under the switch above it. */
  nested?: boolean;
}

export type TextFieldProps = FieldRowProps & Omit<DraftFieldProps, "id" | "aria-label">;

/** A row with a `DraftField` named by the row's label. */
export function TextField({ label, description, anchor, stacked, nested, ...field }: TextFieldProps) {
  const id = useId();
  return (
    <Row label={label} description={description} anchor={anchor} htmlFor={id} stacked={stacked} nested={nested} disabled={field.disabled}>
      <Field {...field} id={id} />
    </Row>
  );
}

export type TimeFieldProps = FieldRowProps & Pick<DraftFieldProps, "value" | "onCommit" | "required" | "suffix" | "disabled">;

/** A row with a field for a time of day (`HH:MM`), committed on blur or Return like a `DraftField`. Without
 *  `required` it may be cleared, which commits an empty value (a range without an end). */
export function TimeField({ label, description, anchor, stacked, nested, ...field }: TimeFieldProps) {
  const id = useId();
  return (
    <Row label={label} description={description} anchor={anchor} htmlFor={id} stacked={stacked} nested={nested} disabled={field.disabled}>
      <Field {...field} id={id} type="time" />
    </Row>
  );
}

export type DateFieldProps = TimeFieldProps;

/** A row with a field for a day (`YYYY-MM-DD`, an expiry, a start date), committed on blur or Return like a
 *  `DraftField`. Without `required` it may be cleared, which commits an empty value (no date). */
export function DateField({ label, description, anchor, stacked, nested, ...field }: DateFieldProps) {
  const id = useId();
  return (
    <Row label={label} description={description} anchor={anchor} htmlFor={id} stacked={stacked} nested={nested} disabled={field.disabled}>
      <Field {...field} id={id} type="date" />
    </Row>
  );
}

export interface NumberFieldProps extends FieldRowProps {
  value: number;
  onCommit: FieldCommit<number>;
  /** Without both ends the field checks only for a whole number; the app's save refuses the rest. */
  min?: number;
  max?: number;
  suffix?: string;
  disabled?: boolean;
  texts?: Partial<FieldTexts>;
}

/** A row with a field for a whole number from `min` to `max`; anything else stays in the field with the range
 *  below it and never reaches the app. Arrow-key steps commit after a pause. */
export function NumberField({ label, description, anchor, stacked, nested, value, onCommit, min, max, suffix, disabled, texts }: NumberFieldProps) {
  const id = useId();
  return (
    <Row label={label} description={description} anchor={anchor} htmlFor={id} stacked={stacked} nested={nested} disabled={disabled}>
      <Field id={id} type="number" value={String(value)} onCommit={(text) => onCommit(Number(text))} min={min} max={max} texts={texts} suffix={suffix} disabled={disabled} />
    </Row>
  );
}
