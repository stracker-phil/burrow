import { chordOfEvent, formatBinding, type KeyLike } from "../keys/chord";
import { isTextInput, keyVerdict, type KeydownLike } from "../keys/dispatch";
import { boundKeyOf, getPageCommand, listPageCommands, type PageCommand } from "./registry";
import { execute, isEnabled } from "./run";
import { scopeDepth } from "./scopes";

/** The part of a `keydown` event the window's command handler uses. */
export interface PageKeydown extends KeydownLike {
  preventDefault(): void;
  stopPropagation(): void;
}

/** Whether the command a fallback stands in for can answer the key itself. */
function ownerAnswers(command: PageCommand): boolean {
  const owner = command.fallbackFor === undefined ? undefined : getPageCommand(command.fallbackFor);
  return owner !== undefined && isEnabled(owner);
}

/** The command a key press stands for: bound to exactly this chord, its scope active and enabled. A fallback
 *  fits only while the command it stands in for is not enabled, and a `skipInText` command not while the
 *  event's target is a text field. When several fit, the one in the innermost scope wins; null when none does. */
export function pageCommandForKey(event: KeyLike & { target?: EventTarget | null }): PageCommand | null {
  const chord = chordOfEvent(event);
  if (!chord) return null;
  const pressed = formatBinding(chord);
  const inText = isTextInput(event.target);
  let found: PageCommand | null = null;
  for (const command of listPageCommands()) {
    if (boundKeyOf(command.id) !== pressed || !isEnabled(command)) continue;
    if (ownerAnswers(command) || (inText && command.skipInText)) continue;
    if (!found || scopeDepth(command.scope) > scopeDepth(found.scope)) found = command;
  }
  return found;
}

/** Answers one `keydown` of the window: finds the command and follows `keyVerdict`. A key that runs a command
 *  or is a held key of one is taken (`preventDefault`, `stopPropagation`); every other key passes untouched. */
export function handlePageKeydown(event: PageKeydown) {
  const command = pageCommandForKey(event);
  if (!command) return;
  const verdict = keyVerdict(event, command);
  if (verdict === "pass") return;
  event.preventDefault();
  event.stopPropagation();
  if (verdict === "run") execute(command);
}

/** Routes the window's keys to the page commands, ahead of every other key handler (capture phase); returns
 *  the function that stops it. Call once per window, from an effect. */
export function installPageKeys(): () => void {
  window.addEventListener("keydown", handlePageKeydown, true);
  return () => window.removeEventListener("keydown", handlePageKeydown, true);
}
