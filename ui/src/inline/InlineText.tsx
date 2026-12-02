import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";

export interface InlineTextProps {
  value: string;
  /** Shown while the value is empty, and in the empty field. */
  placeholder?: string;
  /** The accessible name of the text and of its field. */
  label: string;
  /** Called with the edited text (trimmed; a multiline text only at its end) when it changed. */
  onSave: (text: string) => void;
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
 *  old value, and the focus goes back to the text. Leaving the app keeps the field open for the return. */
export function InlineText({ value, placeholder = "", label, onSave, multiline = false, required = false, readOnly = false, editing, onEditingChange, className }: InlineTextProps) {
  const [ownEditing, setOwnEditing] = useState(false);
  const isEditing = !readOnly && (editing ?? ownEditing);
  const [draft, setDraft] = useState(value);
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const shown = useRef<HTMLButtonElement>(null);
  /** How Return or Escape ended the edit; null while typing or when the field lost the focus. */
  const exit = useRef<"save" | "cancel" | null>(null);
  const refocus = useRef(false);

  const setEditing = (on: boolean) => {
    setOwnEditing(on);
    onEditingChange?.(on);
  };

  const [editedFrom, setEditedFrom] = useState<boolean>(false);
  if (isEditing !== editedFrom) {
    setEditedFrom(isEditing);
    if (isEditing) setDraft(value);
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

  const classes = (...extra: (string | false)[]) => ["inline-text", ...extra, className].filter(Boolean).join(" ");

  if (readOnly) return <span className={classes("inline-text--read-only")}>{value || "—"}</span>;

  if (!isEditing) {
    return (
      <button ref={shown} type="button" className={classes(!value && "inline-text--empty")} aria-label={label} onClick={() => setEditing(true)}>
        {value || placeholder}
      </button>
    );
  }

  const finish = () => {
    if (exit.current === null && !document.hasFocus()) return;
    const text = multiline ? draft.trimEnd() : draft.trim();
    if (exit.current !== "cancel" && text !== value && (text || !required)) onSave(text);
    refocus.current = true;
    setEditing(false);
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
    placeholder,
    value: draft,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: finish,
    onKeyDown,
    // Inside a clickable row or tab, a click in the field stays in the field.
    onClick: (e: { stopPropagation(): void }) => e.stopPropagation(),
    onPointerDown: (e: { stopPropagation(): void }) => e.stopPropagation(),
  };
  return multiline ? <textarea rows={Math.max(2, draft.split("\n").length)} {...props} /> : <input {...props} />;
}
