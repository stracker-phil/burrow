import { useState, type ReactNode } from "react";
import { chordLabel, type Chord } from "../keys/chord";
import { confirm } from "../modal/confirm";
import { matching } from "../rank/rank";
import { textsOf } from "../texts";
import { Group } from "./blocks";
import { SettingsFilter } from "./SettingsFilter";
import { SHORTCUT_TEXTS, type ShortcutTexts } from "./ShortcutRecorder";
import { FixedShortcutRow, reassignQuestion, ShortcutRow } from "./ShortcutRow";

/** One key of the Shortcuts page. */
export interface ShortcutItem {
  /** What the app stores the key under; also the row's `anchor`, so the Settings search can reveal it. */
  id: string;
  title: string;
  /** Where the key works or what the command does; the filter reads it. */
  description?: string;
  binding: string | null;
  defaultBinding: string | null;
  /** Listed with its key caps and no controls: the system's or the app menu's key. */
  fixed?: boolean;
  /** False for a command that must keep a key. */
  removable?: boolean;
  /** Whether a pressed chord may be recorded here; a press it turns down is ignored. */
  accepts?: (chord: Chord) => boolean;
}

export interface ShortcutGroup {
  id: string;
  /** Where its keys work: "In the main window". */
  title: string;
  description?: ReactNode;
  /** Its id in the page's `rows`, so the Settings search reveals the group. */
  anchor?: string;
  rows: readonly ShortcutItem[];
}

/** Another command that holds a key. */
export interface ShortcutHolder {
  id: string;
  title: string;
}

export interface ShortcutsPageTexts extends ShortcutTexts {
  /** The filter field's accessible name. */
  filter: string;
  filterPlaceholder: string;
  noResults: string;
}

const TEXTS: ShortcutsPageTexts = {
  ...SHORTCUT_TEXTS,
  filter: "Search shortcuts",
  filterPlaceholder: "Search commands",
  noResults: "No matching commands.",
};

export interface ShortcutsPageProps {
  /** The groups and their rows in the order shown. */
  groups: readonly ShortcutGroup[];
  /** The other commands that hold `binding` where `item` would use it; the page asks before it takes the key
   *  from them. */
  holders: (item: ShortcutItem, binding: string) => readonly ShortcutHolder[];
  /** Why `item` cannot have `binding` (a menu key without ⌘, a key the system keeps), also through a promise
   *  (asked of Rust); the reason shows on the row until its next change. */
  refuse?: (item: ShortcutItem, binding: string) => string | undefined | Promise<string | undefined>;
  /** Saves a recorded key, the default on Reset or null on Remove, in one step with `takenFrom`: the ids of
   *  the commands that lose the key, which the owner agreed to. */
  onChange: (item: ShortcutItem, binding: string | null, takenFrom: string[]) => void;
  onRecordingChange?: (recording: boolean) => void;
  /** The filter field above the groups; on unless set to false. */
  filter?: boolean;
  texts?: Partial<ShortcutsPageTexts>;
}

/** Settings → Shortcuts: every key grouped by where it works, each recordable, resettable and removable. A
 *  key another command holds moves only after a confirmation (`ConfirmHost` shows it). The filter narrows
 *  the rows by title, description and group title; rows and groups keep their order. */
export function ShortcutsPage({ groups, holders, refuse, onChange, onRecordingChange, filter = true, texts }: ShortcutsPageProps) {
  const text = textsOf(TEXTS, texts);
  const [query, setQuery] = useState("");
  const [refusals, setRefusals] = useState<Record<string, string>>({});

  const change = async (item: ShortcutItem, binding: string | null) => {
    const reason = binding === null ? undefined : await refuse?.(item, binding);
    setRefusals((before) => {
      const next = { ...before };
      delete next[item.id];
      return reason ? { ...next, [item.id]: reason } : next;
    });
    if (reason) return;
    if (binding === null) return onChange(item, null, []);
    // By label, so the same key in stored form and as an accelerator counts as one.
    if (chordLabel(binding) === chordLabel(item.binding)) return;
    const held = holders(item, binding);
    const question = reassignQuestion({ binding, command: item.title, holders: held.map((holder) => holder.title) }, texts);
    if (held.length > 0 && !(await confirm(question))) return;
    onChange(
      item,
      binding,
      held.map((holder) => holder.id),
    );
  };

  const shown = groups
    .map((group) => ({ ...group, rows: matching([...group.rows], query, (item) => [item.title, `${item.description ?? ""} ${group.title}`]) }))
    .filter((group) => group.rows.length > 0);

  return (
    <>
      {filter && <SettingsFilter value={query} onChange={setQuery} label={text.filter} placeholder={text.filterPlaceholder} />}
      {shown.length === 0 && (
        <p className="settings__empty" role="status">
          {text.noResults}
        </p>
      )}
      {shown.map((group) => (
        <Group key={group.id} title={group.title} description={group.description} anchor={group.anchor}>
          {group.rows.map((item) =>
            item.fixed ? (
              <FixedShortcutRow key={item.id} title={item.title} description={item.description} anchor={item.id} binding={item.binding} />
            ) : (
              <ShortcutRow
                key={item.id}
                title={item.title}
                description={item.description}
                anchor={item.id}
                binding={item.binding}
                defaultBinding={item.defaultBinding}
                removable={item.removable}
                error={refusals[item.id]}
                accepts={item.accepts}
                onChange={(binding) => void change(item, binding)}
                onRecordingChange={onRecordingChange}
                texts={texts}
              />
            ),
          )}
        </Group>
      ))}
    </>
  );
}
