import { useEffect, useId, useState } from "react";
import type { DataAttributes } from "../attributes";
import { textsOf } from "../texts";
import { usePresentValue } from "../motion/motion";
import { countHost, runConfirmed, useConfirmation, useRunning, type Confirmation } from "./confirm";
import { Modal } from "./Modal";

export interface ConfirmTexts {
  cancel: string;
  /** The message of a failed `run` that is no `Error`. */
  failed: string;
}

/** How long a question's `run` holds the sheet before Cancel and Escape may leave it. */
const STUCK_MS = 10_000;

const TEXTS: ConfirmTexts = { cancel: "Cancel", failed: "That didn't work." };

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
  /** A press on the scrim cancels. Default false: the sheet stays until it is answered. */
  dismissOnScrim?: boolean;
  /** The action runs: both buttons are off, and Escape and the scrim do nothing. */
  busy?: boolean;
  /** While `busy`, Cancel and Escape still cancel: for an action that has run too long to wait for. */
  leaveWhileBusy?: boolean;
  /** Why the action failed, under the text. */
  error?: string;
  /** Fading out after it was answered (`usePresence`); it takes no keys or presses. */
  leaving?: boolean;
  attributes?: DataAttributes;
  cancelAttributes?: DataAttributes;
  actionAttributes?: DataAttributes;
  texts?: Partial<ConfirmTexts>;
}

/** A confirmation before a destructive action: Cancel (also Escape, and where focus starts
 *  unless `defaultButton` is "action") and the red action button, or a primary one when nothing is lost. */
export function ConfirmSheet({ title, text, action, cancel, defaultButton = "cancel", items, safe = false, onCancel, onConfirm, dismissOnScrim, busy = false, leaveWhileBusy = false, error, leaving, attributes, cancelAttributes, actionAttributes, texts }: ConfirmSheetProps) {
  const id = useId();
  const cancelLabel = cancel ?? textsOf(TEXTS, texts).cancel;
  return (
    <Modal role="alertdialog" className="sheet--narrow" labelledBy={`${id}-title`} describedBy={`${id}-text`} dismissOnScrim={dismissOnScrim} leaving={leaving} attributes={attributes} onClose={() => (!busy || leaveWhileBusy) && onCancel()}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-text`}>{text}</p>
      {items && items.length > 0 && (
        <ul className="sheet__list scroller">
          {items.map((item, at) => (
            <li key={at}>{item}</li>
          ))}
        </ul>
      )}
      {error && (
        <p className="sheet__error" role="alert">
          {error}
        </p>
      )}
      <div className="sheet__actions" aria-busy={busy || undefined}>
        <button type="button" className="btn" autoFocus={defaultButton === "cancel"} disabled={busy && !leaveWhileBusy} onClick={onCancel} {...cancelAttributes}>
          {cancelLabel}
        </button>
        <button type="button" className={safe ? "btn btn--primary" : "btn btn--danger"} autoFocus={defaultButton === "action"} disabled={busy} onClick={onConfirm} {...actionAttributes}>
          {action}
        </button>
      </div>
    </Modal>
  );
}

/** Shows the question `confirm()` asked, in whichever window mounts it; an answered one fades out. */
export function ConfirmHost({ texts }: { texts?: Partial<ConfirmTexts> }) {
  useEffect(countHost, []);
  const { value: confirmation, leaving } = usePresentValue(useConfirmation());
  if (!confirmation) return null;
  return <OpenConfirmation key={confirmation.id} confirmation={confirmation} leaving={leaving} texts={texts} />;
}


function OpenConfirmation({ confirmation, leaving, texts }: { confirmation: Confirmation; leaving: boolean; texts?: Partial<ConfirmTexts> }) {
  const busy = useRunning(confirmation);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    setStuck(false);
    if (!busy) return;
    const timer = setTimeout(() => setStuck(true), STUCK_MS);
    return () => clearTimeout(timer);
  }, [busy]);
  const [error, setError] = useState<string>();
  const { run } = confirmation;
  const confirm = async () => {
    if (!run) return confirmation.answer(true);
    setError(undefined);
    try {
      await runConfirmed(confirmation, run);
      confirmation.answer(true);
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : textsOf(TEXTS, texts).failed);
    }
  };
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
      busy={busy}
      leaveWhileBusy={stuck}
      error={error}
      leaving={leaving}
      attributes={confirmation.attributes}
      cancelAttributes={confirmation.cancelAttributes}
      actionAttributes={confirmation.actionAttributes}
      onCancel={() => confirmation.answer(false)}
      onConfirm={() => void confirm()}
      texts={texts}
    />
  );
}
