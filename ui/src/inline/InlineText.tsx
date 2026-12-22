import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { classNames } from "../classNames";

export interface InlineTextProps {
  value: string;
  /** Shown while the value is empty, and in the empty field. */
  placeholder?: string;
  /** The accessible name of the field; the text reads "label: value" (the label alone while empty). */
  label: string;
  /** Called with the edited text (trimmed; a multiline text only at its end) when it changed. Returns nothing,
   *  or the reason it refuses the text (also through a promise): the field then stays open with the reason. */
  onSave: (text: string) => string | void | Promise<string | void>;
  /** Return adds a line and ⌘↩ saves. */
  multiline?: boolean;
  /** An emptied field saves nothing: the old value comes back. */
  required?: boolean;
  /** Plain text that can't be edited; an empty value shows a dash. */
  readOnly?: boolean;
  /** Edit mode held by the app, for a menu item or command that starts editing ("Rename"). */
  editing?: boolean;
  onEditingChange?: (editing: boolean) => void;
  className?: string;
}

/** Text that turns into a field on click: Return (⌘↩ when multiline) or leaving the field saves, Escape keeps the
 *  old value, and the focus goes back to the text. Leaving the app keeps the field open for the return; so does a
 *  refused text, with the reason under it. */
export function InlineText({ value, placeholder = "", label, onSave, multiline = false, required = false, readOnly = false, editing, onEditingChange, className }: InlineTextProps) {
  const [ownEditing, setOwnEditing] = useState(false);
  const isEditing = !readOnly && (editing ?? ownEditing);
  const [draft, setDraft] = useState(value);
  const [refusal, setRefusal] = useState<string | undefined>();
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const shown = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  /** How Return or Escape ended the edit; null while typing or when the field lost the focus. */
  const exit = useRef<"save" | "cancel" | null>(null);
  const refocus = useRef(false);
  /** Counts saves: only the answer to the latest one counts. */
  const turn = useRef(0);
  /** The text whose save is under way: leaving the field again with it does not send it twice. */
  const saving = useRef<string | null>(null);

  const setEditing = (on: boolean) => {
    setOwnEditing(on);
    onEditingChange?.(on);
  };

  const [editedFrom, setEditedFrom] = useState<boolean>(false);
  if (isEditing !== editedFrom) {
    setEditedFrom(isEditing);
    if (isEditing) setDraft(value);
    setRefusal(undefined);
  }

  useEffect(() => {
    if (isEditing) {
      exit.current = null;
      field.current?.focus();
      field.current?.select();
    } else if (refocus.current) {
      refocus.current = false;
      shown.current?.focus();
    }
  }, [isEditing]);

  const classes = (...extra: (string | false)[]) => classNames("inline-text", ...extra, className);

  if (readOnly) return <span className={classes("inline-text--read-only")}>{value || "—"}</span>;

  if (!isEditing) {
    return (
      <button ref={shown} type="button" className={classes(!value && "inline-text--empty")} aria-label={value ? `${label}: ${value}` : label} onClick={() => setEditing(true)}>
        {value || placeholder}
      </button>
    );
  }

  const close = () => {
    refocus.current = true;
    setEditing(false);
  };

  const finish = () => {
    if (exit.current === null && !document.hasFocus()) return;
    const text = multiline ? draft.trimEnd() : draft.trim();
    if (exit.current === "cancel" || text === value || (!text && required)) return close();
    if (text === saving.current) return;
    const savedByReturn = exit.current === "save";
    const keepEditing = () => {
      exit.current = null;
      if (savedByReturn) field.current?.focus();
    };
    turn.current += 1;
    const mine = turn.current;
    const settle = (reason: string | void) => {
      if (mine !== turn.current) return;
      saving.current = null;
      if (!reason) return close();
      setRefusal(reason);
      keepEditing();
    };
    const verdict = onSave(text);
    // A rejected save keeps the field open with the draft; reporting the failure is the app's.
    if (!(verdict instanceof Promise)) return settle(verdict);
    saving.current = text;
    void verdict.then(settle, () => {
      if (mine !== turn.current) return;
      saving.current = null;
      keepEditing();
    });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") exit.current = "cancel";
    else if (e.key === "Enter" && (!multiline || e.metaKey)) exit.current = "save";
    else return;
    e.preventDefault();
    e.stopPropagation();
    field.current?.blur();
  };

  const props = {
    ref: field,
    className: classes("inline-text--editing"),
    "aria-label": label,
    "aria-invalid": refusal ? true : undefined,
    "aria-errormessage": refusal ? errorId : undefined,
    placeholder,
    value: draft,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft(e.target.value);
      setRefusal(undefined);
    },
    onBlur: finish,
    onKeyDown,
    // Inside a clickable row or tab, a click in the field stays in the field.
    onClick: (e: { stopPropagation(): void }) => e.stopPropagation(),
    onPointerDown: (e: { stopPropagation(): void }) => e.stopPropagation(),
  };
  return (
    <>
      {multiline ? <textarea {...props} /> : <input {...props} />}
      {refusal && (
        <span id={errorId} className="inline-text__error" role="alert">
          {refusal}
        </span>
      )}
    </>
  );
}
