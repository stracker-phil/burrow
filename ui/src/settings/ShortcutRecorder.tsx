import { useState, type KeyboardEvent } from "react";
import { chordLabel, chordOfEvent, formatBinding } from "../keys/chord";
import { textsOf } from "../texts";

export interface ShortcutTexts {
  /** The recorder's accessible name while idle. */
  record: (command: string) => string;
  /** Its accessible name while it records. */
  press: (command: string) => string;
  /** Shown in the recorder while it records. */
  pressKeys: string;
  /** Shown for a command without a key. */
  none: string;
  reset: (command: string) => string;
  resetTitle: string;
  remove: (command: string) => string;
  removeTitle: string;
  /** The question's title when a recorded key is another command's. */
  usedBy: (keys: string, holders: readonly string[]) => string;
  reassignText: (command: string, holders: readonly string[]) => string;
  reassign: string;
}

const quoted = (names: readonly string[]) => names.map((name) => `“${name}”`).join(" and ");

export const SHORTCUT_TEXTS: ShortcutTexts = {
  record: (command) => `Record shortcut for ${command}`,
  press: (command) => `Press the new shortcut for ${command}`,
  pressKeys: "Press keys…",
  none: "None",
  reset: (command) => `Reset ${command}`,
  resetTitle: "Reset to default",
  remove: (command) => `Remove shortcut for ${command}`,
  removeTitle: "Remove shortcut",
  usedBy: (keys, holders) => `${keys} is used by ${quoted(holders)}`,
  reassignText: (command, holders) => `Reassign it to “${command}”? ${quoted(holders)} will have no shortcut.`,
  reassign: "Reassign",
};

export interface ShortcutRecorderProps {
  /** The current binding in stored form (`Mod+Shift+K`) or as a Tauri accelerator; null for none. */
  value: string | null;
  /** The command's title, which names the recorder for assistive tech. */
  name: string;
  /** The recorded binding in stored form, or null when it was cleared. The app checks it and saves it. */
  onChange: (binding: string | null) => void;
  texts?: Partial<ShortcutTexts>;
}

const bare = (event: KeyboardEvent) => !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;

/** Shows a command's key; a click records the next key press. While it records it carries `data-recording`,
 *  so the window's shortcuts rest: Escape cancels, ⌫ or ⌦ clears the key, Tab and a click elsewhere leave. */
export function ShortcutRecorder({ value, name, onChange, texts }: ShortcutRecorderProps) {
  const [recording, setRecording] = useState(false);
  const text = textsOf(SHORTCUT_TEXTS, texts);
  const label = chordLabel(value);

  const onRecordingKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    // Tab is never a shortcut: it moves the focus on, which ends the recording.
    if (!recording || event.key === "Tab") return;
    event.preventDefault();
    event.stopPropagation();
    if (bare(event) && event.key === "Escape") return setRecording(false);
    if (bare(event) && (event.key === "Backspace" || event.key === "Delete")) {
      setRecording(false);
      return onChange(null);
    }
    const chord = chordOfEvent(event);
    // A modifier alone: keep listening.
    if (!chord) return;
    setRecording(false);
    onChange(formatBinding(chord));
  };

  return (
    <button
      type="button"
      className="settings-recorder"
      data-recording={recording || undefined}
      data-unbound={(!label && !recording) || undefined}
      aria-label={recording ? text.press(name) : text.record(name)}
      onClick={(event) => {
        // WebKit does not focus a clicked button, and the recording ends on blur.
        event.currentTarget.focus();
        setRecording(true);
      }}
      onBlur={() => setRecording(false)}
      onKeyDown={onRecordingKey}
    >
      {recording ? text.pressKeys : label || text.none}
    </button>
  );
}
