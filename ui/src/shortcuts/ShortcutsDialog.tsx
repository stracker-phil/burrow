import { useId, useState } from "react";
import type { DataAttributes } from "../attributes";
import { usePageCommands } from "../commands/hooks";
import { bindingOf, type PageCommand } from "../commands/registry";
import { activePageScopes, getPageScope, scopeDepth } from "../commands/scopes";
import { chordLabel } from "../keys/chord";
import { Modal } from "../modal/Modal";
import { keyCaps } from "../palette/rows";
import { textsOf } from "../texts";

export interface ShortcutsTexts {
  title: string;
  close: string;
  /** The heading over the commands that apply in the whole window (no scope). */
  window: string;
}

const TEXTS: ShortcutsTexts = { title: "Keyboard shortcuts", close: "Close", window: "General" };

export interface ShortcutsDialogProps {
  onClose: () => void;
  /** The scopes whose keys it shows; the ones active when it opens without it. An app whose scopes follow
   *  the focus passes the ones it read before opening. */
  scopes?: readonly string[];
  /** A group's heading for a scope id; the scope's registered label without it. */
  scopeLabel?: (scope: string) => string;
  attributes?: DataAttributes;
  texts?: Partial<ShortcutsTexts>;
}

interface Group {
  /** Undefined for the whole window. */
  scope: string | undefined;
  rows: { id: string; title: string; keys: string }[];
}

/** The commands with a key, by scope: the innermost scope first, the whole window last. A fallback has no
 *  key of its own and no row. */
function groupsOf(commands: readonly PageCommand[], scopes: readonly string[]): Group[] {
  const ordered = [...scopes].sort((a, b) => scopeDepth(b) - scopeDepth(a));
  return [...ordered, undefined]
    .map((scope) => ({
      scope,
      rows: commands
        .filter((command) => command.scope === scope && command.fallbackFor === undefined)
        .map((command) => ({ id: command.id, title: command.title, keys: chordLabel(bindingOf(command.id)) }))
        .filter((row) => row.keys !== ""),
    }))
    .filter((group) => group.rows.length > 0);
}

/** The `?` overview: every page command that has a key now, grouped by the scopes that apply, read from the
 *  window's command registry. The app opens it from a command (`aboveOverlays`, so the key closes it again). */
export function ShortcutsDialog({ onClose, scopes, scopeLabel, attributes, texts }: ShortcutsDialogProps) {
  const id = useId();
  const { title, close, window: windowLabel } = textsOf(TEXTS, texts);
  const commands = usePageCommands();
  // Read once: the sheet itself must not change which scopes count as active.
  const [atOpen] = useState(activePageScopes);
  const heading = (scope: string | undefined) => (scope === undefined ? windowLabel : (scopeLabel?.(scope) ?? getPageScope(scope)?.label ?? scope));
  return (
    <Modal className="shortcuts" attributes={attributes} labelledBy={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{title}</h2>
      {/* Only the list scrolls: Close stays in view. */}
      <div className="shortcuts__list scroller">
        {groupsOf(commands, scopes ?? atOpen).map((group) => (
          <section key={group.scope ?? ""} className="shortcuts__group" aria-label={heading(group.scope)}>
            <h3 className="shortcuts__heading">{heading(group.scope)}</h3>
            <dl className="shortcuts__rows">
              {group.rows.map((row) => (
                <div key={row.id} className="shortcuts__row">
                  <dt>{row.title}</dt>
                  <dd aria-label={row.keys}>
                    {keyCaps(row.keys).map((cap, at) => (
                      <kbd key={at} className="keycap">
                        {cap}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="sheet__actions">
        <button type="button" className="btn" onClick={onClose}>
          {close}
        </button>
      </div>
    </Modal>
  );
}
