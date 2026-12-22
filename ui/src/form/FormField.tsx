import { useId, type ReactNode } from "react";
import type { AppError } from "../requests/appError";

/** What `FormField` hands its control so the label, the hint and the error belong to it. */
export interface FieldControlProps {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
}

export interface FormFieldProps {
  label: string;
  /** The control, given the props that tie it to the label and the error line. */
  children: (control: FieldControlProps) => ReactNode;
  /** What is wrong with the value (Rust's message for this field); shown under the control. */
  error?: string | null;
  /** One line under the control while there is no error. */
  hint?: string;
}

/** One labelled field of a form or sheet: the label above, the control, and a line under it that holds the
 *  hint or the error. The line keeps its height when the error comes and goes, so nothing below moves. */
export function FormField({ label, children, error, hint }: FormFieldProps) {
  const id = useId();
  const lineId = `${id}-line`;
  const line = error || hint;
  return (
    <div className="form-field">
      <label className="form-field__label" htmlFor={id}>
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": line ? lineId : undefined })}
      <span id={lineId} className="form-field__line" data-error={error ? true : undefined} role={error ? "alert" : undefined}>
        {line}
      </span>
    </div>
  );
}

/** The field messages of a refused save, by path (`{ name: "is taken" }`), for the form's `FormField`s;
 *  empty for an error that is about no field. */
export function fieldErrors(error: AppError | null | undefined): Record<string, string> {
  return error?.field ? { [error.field.path]: error.field.message } : {};
}
