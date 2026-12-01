import { RotateCcw, X } from "lucide-react";
import type { ReactNode } from "react";
import { chordLabel } from "../keys/chord";
import type { Question } from "../modal/confirm";
import { textsOf } from "../texts";
import { Row } from "./blocks";
import { SHORTCUT_TEXTS, ShortcutRecorder, type ShortcutTexts } from "./ShortcutRecorder";

interface SlotButtonProps {
  shown: boolean;
  label: string;
  title: string;
  onClick: () => void;
  children: ReactNode;
}

/** A small button that keeps its place while hidden: not drawn, out of the tab order and the accessibility tree. */
function SlotButton({ shown, label, title, onClick, children }: SlotButtonProps) {
  if (!shown) return <span className="icon-btn icon-btn--tiny settings-shortcut__slot" aria-hidden="true" />;
  return (
    <button type="button" className="icon-btn icon-btn--tiny" aria-label={label} title={title} onClick={onClick}>
      {children}
    </button>
  );
}

export interface ShortcutRowProps {
  /** The command's title. */
  title: string;
  /** Where the key works, or what the command does. */
  description?: ReactNode;
  anchor?: string;
  binding: string | null;
  defaultBinding: string | null;
  /** A recorded key, null for a cleared one, or the default on Reset. The app asks before it takes a key
   *  another command holds (`reassignQuestion`) and saves. */
  onChange: (binding: string | null) => void;
  texts?: Partial<ShortcutTexts>;
}

/** A Shortcuts row: the command, its recorder, Reset while the key differs from the default and Remove while
 *  there is a key. Both buttons keep their slot, so the recorder never moves. */
export function ShortcutRow({ title, description, anchor, binding, defaultBinding, onChange, texts }: ShortcutRowProps) {
  const text = textsOf(SHORTCUT_TEXTS, texts);
  // By label, so the same key in stored form and as an accelerator counts as one.
  const changed = chordLabel(binding) !== chordLabel(defaultBinding);
  return (
    <Row label={title} description={description} anchor={anchor}>
      <span className="settings-shortcut">
        <SlotButton shown={changed} label={text.reset(title)} title={text.resetTitle} onClick={() => onChange(defaultBinding)}>
          <RotateCcw size={11} aria-hidden="true" />
        </SlotButton>
        <SlotButton shown={chordLabel(binding) !== ""} label={text.remove(title)} title={text.removeTitle} onClick={() => onChange(null)}>
          <X size={11} aria-hidden="true" />
        </SlotButton>
        <ShortcutRecorder value={binding} name={title} onChange={onChange} texts={texts} />
      </span>
    </Row>
  );
}

export interface Reassignment {
  /** The key that is taken, in stored form. */
  binding: string;
  /** The title of the command that gets it. */
  command: string;
  /** The titles of the commands that hold it now and lose it. */
  holders: readonly string[];
}

/** The question to ask before a key moves from the commands that hold it, for `confirm` or the app's own
 *  sheet; the app moves the key on a yes. */
export function reassignQuestion({ binding, command, holders }: Reassignment, texts?: Partial<ShortcutTexts>): Question {
  const text = textsOf(SHORTCUT_TEXTS, texts);
  return { title: text.usedBy(chordLabel(binding), holders), text: text.reassignText(command, holders), action: text.reassign };
}
