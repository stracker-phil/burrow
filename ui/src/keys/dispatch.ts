import { overlayTakesKeys } from "../overlay/overlays";
import { chordOfEvent, type KeyLike } from "./chord";

/** The part of a `keydown` event the window's key handling decides on. */
export interface KeydownLike extends KeyLike {
  target?: EventTarget | null;
  isComposing?: boolean;
  keyCode?: number;
  repeat?: boolean;
}

const NOT_TYPED_IN = ["checkbox", "radio", "button", "submit", "reset", "range", "file", "color", "image"];

const EDITABLE = '[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';

/** Whether keys pressed on `target` type into it: a text field, a text area, a select or editable content. */
export function isTextInput(target: EventTarget | null | undefined): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.closest(EDITABLE)) return true;
  if (target instanceof HTMLInputElement) return !NOT_TYPED_IN.includes(target.type);
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

/** Whether `target` is in a field that records a shortcut (`[data-recording]`): every key, Escape included,
 *  is the new binding there. */
export function isRecordingTarget(target: EventTarget | null | undefined): boolean {
  return target instanceof Element && target.closest("[data-recording]") !== null;
}

/** Whether the focused element keeps this key press for itself, so no shortcut may answer it: every key in a
 *  recording field, and in a text field everything but ⌘ and ⌃ combinations and a bare Escape. */
export function typingTakesKey(event: KeydownLike): boolean {
  if (isRecordingTarget(event.target)) return true;
  if (!isTextInput(event.target)) return false;
  const chord = chordOfEvent(event);
  if (!chord || chord.mod || chord.ctrl) return false;
  return !(chord.key === "Escape" && !chord.alt && !chord.shift);
}

const PRESSABLE = 'button, a[href], input[type="checkbox"], [role="button"], [role="option"], [role="menuitem"]';

/** Whether a bare Return or Space presses the focused button, link or checkbox, which goes before any
 *  shortcut on those keys. */
export function activatesControl(event: KeydownLike): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  if (event.key !== "Enter" && event.key !== " ") return false;
  return event.target instanceof Element && event.target.closest(PRESSABLE) !== null;
}

/** What the window does with a key press a shortcut is bound to: `run` it, `swallow` it (take the key and do
 *  nothing) or `pass` it on untouched. */
export type KeyVerdict = "run" | "swallow" | "pass";

export interface KeyVerdictOptions {
  /** The command keeps firing while its key is held (zoom, stepping); others run once per press. */
  repeatable?: boolean;
  /** The command also runs while a sheet, popover or menu is open (zoom, a shortcuts sheet). */
  aboveOverlays?: boolean;
  /** The command leaves even its ⌘ or ⌃ key to a focused text field (⌘⌫ deletes text there). */
  skipInText?: boolean;
}

/** Decides whether a window-level shortcut may answer this key press, so every app's key handler applies the
 *  same rules: never during text composition, in a recording or text field (where ⌘ and ⌃ keys still act,
 *  unless the command is `skipInText`), on a focused control, or under an open overlay; a held key is taken but runs again only for a repeatable command. */
export function keyVerdict(event: KeydownLike, options: KeyVerdictOptions = {}): KeyVerdict {
  // WebKit reports the key press that ends a composition with `isComposing` false and key code 229.
  if (event.isComposing || event.keyCode === 229) return "pass";
  if (typingTakesKey(event) || activatesControl(event)) return "pass";
  if (options.skipInText && isTextInput(event.target)) return "pass";
  if (!options.aboveOverlays && overlayTakesKeys()) return "pass";
  return event.repeat && !options.repeatable ? "swallow" : "run";
}
