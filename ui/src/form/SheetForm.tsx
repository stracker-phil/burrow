import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { DataAttributes } from "../attributes";
import { Modal } from "../modal/Modal";
import { textsOf } from "../texts";

export interface SheetFormTexts {
  cancel: string;
}

const TEXTS: SheetFormTexts = { cancel: "Cancel" };

export interface SheetFormProps {
  title: string;
  /** The submit button's label ("Create", "Save"). */
  action: string;
  /** Submits; a promise holds the buttons off until it settles. The app closes the sheet on success; a
   *  rejection keeps it open with what was typed (the app shows why, in a `FormField`'s error). */
  onSubmit: () => unknown;
  onCancel: () => void;
  /** False while the form cannot be submitted (a required field empty). */
  canSubmit?: boolean;
  children: ReactNode;
  /** A press beside the sheet closes it; off by default, so a stray click never loses what was typed. */
  dismissOnScrim?: boolean;
  /** `sheet--narrow` or the app's own size. */
  className?: string;
  leaving?: boolean;
  attributes?: DataAttributes;
  texts?: Partial<SheetFormTexts>;
}

/** A form in a sheet: title, fields, Cancel and the action, Return submits, Escape cancels. */
export function SheetForm({ title, action, onSubmit, onCancel, canSubmit = true, children, dismissOnScrim = false, className, leaving, attributes, texts }: SheetFormProps) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const { cancel } = textsOf(TEXTS, texts);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || busy) return;
    const result = onSubmit();
    if (!(result instanceof Promise)) return;
    setBusy(true);
    void result.catch(() => {}).finally(() => setBusy(false));
  };
  return (
    <Modal className={className} labelledBy={`${id}-title`} dismissOnScrim={dismissOnScrim} leaving={leaving} attributes={attributes} onClose={onCancel}>
      <h2 id={`${id}-title`}>{title}</h2>
      <form className="sheet__form" aria-labelledby={`${id}-title`} onSubmit={submit}>
        {children}
        <div className="sheet__actions">
          <button type="button" className="btn" onClick={onCancel}>
            {cancel}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!canSubmit || busy}>
            {action}
          </button>
        </div>
      </form>
    </Modal>
  );
}
