import { useId } from "react";
import type { DataAttributes } from "../attributes";
import { textsOf } from "../texts";
import { useConfirmation } from "./confirm";
import { Modal } from "./Modal";

export interface ConfirmTexts {
  cancel: string;
}

const TEXTS: ConfirmTexts = { cancel: "Cancel" };

export interface ConfirmSheetProps {
  title: string;
  text: string;
  action: string;
  /** The cancel button's label; `texts.cancel` without it. */
  cancel?: string;
  /** The button focus starts on. Default "cancel". */
  defaultButton?: "cancel" | "action";
  /** A list under the text. */
  items?: readonly string[];
  safe?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** A press on the scrim cancels; false keeps the sheet until it is answered. Default true. */
  dismissOnScrim?: boolean;
  attributes?: DataAttributes;
  texts?: Partial<ConfirmTexts>;
}

/** A confirmation before a destructive action: Cancel (also Escape or a press on the scrim, and where focus starts
 *  unless `defaultButton` is "action") and the red action button, or a primary one when nothing is lost. */
export function ConfirmSheet({ title, text, action, cancel, defaultButton = "cancel", items, safe = false, onCancel, onConfirm, dismissOnScrim, attributes, texts }: ConfirmSheetProps) {
  const id = useId();
  const cancelLabel = cancel ?? textsOf(TEXTS, texts).cancel;
  return (
    <Modal role="alertdialog" className="sheet--narrow" labelledBy={`${id}-title`} describedBy={`${id}-text`} dismissOnScrim={dismissOnScrim} attributes={attributes} onClose={onCancel}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-text`}>{text}</p>
      {items && items.length > 0 && (
        <ul className="sheet__list scroller">
          {items.map((item, at) => (
            <li key={at}>{item}</li>
          ))}
        </ul>
      )}
      <div className="sheet__actions">
        <button type="button" className="btn" autoFocus={defaultButton === "cancel"} onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className={safe ? "btn btn--primary" : "btn btn--danger"} autoFocus={defaultButton === "action"} onClick={onConfirm}>
          {action}
        </button>
      </div>
    </Modal>
  );
}

/** Shows the question `confirm()` asked, in whichever window mounts it. */
export function ConfirmHost({ texts }: { texts?: Partial<ConfirmTexts> }) {
  const confirmation = useConfirmation();
  if (!confirmation) return null;
  return (
    <ConfirmSheet
      title={confirmation.title}
      text={confirmation.text}
      action={confirmation.action}
      cancel={confirmation.cancel}
      defaultButton={confirmation.defaultButton}
      items={confirmation.items}
      safe={confirmation.safe}
      dismissOnScrim={confirmation.dismissOnScrim}
      attributes={confirmation.attributes}
      onCancel={() => confirmation.answer(false)}
      onConfirm={() => confirmation.answer(true)}
      texts={texts}
    />
  );
}
