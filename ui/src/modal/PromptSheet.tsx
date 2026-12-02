import { useId, useState } from "react";
import { textsOf } from "../texts";
import { Modal } from "./Modal";
import { useOpenPrompt } from "./prompt";

export interface PromptTexts {
  cancel: string;
}

const TEXTS: PromptTexts = { cancel: "Cancel" };

export interface PromptSheetProps {
  title: string;
  /** The field's accessible name and placeholder; the title without one. */
  label?: string;
  /** The text the field starts with. */
  value?: string;
  action: string;
  onCancel: () => void;
  /** Return or the action button, with the trimmed text; never a blank one. */
  onSubmit: (text: string) => void;
  texts?: Partial<PromptTexts>;
}

/** A sheet that asks for one line of text: the focus starts in the field, Return sends it, Escape cancels. The
 *  action button is off while the text is blank. */
export function PromptSheet({ title, label, value = "", action, onCancel, onSubmit, texts }: PromptSheetProps) {
  const id = useId();
  const { cancel } = textsOf(TEXTS, texts);
  const [text, setText] = useState(value);
  const trimmed = text.trim();
  return (
    <Modal className="sheet--narrow" labelledBy={`${id}-title`} onClose={onCancel}>
      <h2 id={`${id}-title`}>{title}</h2>
      <form
        className="sheet__form"
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed) onSubmit(trimmed);
        }}
      >
        <input className="input" autoFocus aria-label={label ?? title} placeholder={label} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="sheet__actions">
          <button type="button" className="btn" onClick={onCancel}>
            {cancel}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!trimmed}>
            {action}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Shows the question `prompt()` asked, in whichever window mounts it. */
export function PromptHost({ texts }: { texts?: Partial<PromptTexts> }) {
  const open = useOpenPrompt();
  if (!open) return null;
  return (
    <PromptSheet
      key={open.id}
      title={open.title}
      label={open.label}
      value={open.value}
      action={open.action}
      onCancel={() => open.answer(null)}
      onSubmit={(text) => open.answer(text)}
      texts={texts}
    />
  );
}
