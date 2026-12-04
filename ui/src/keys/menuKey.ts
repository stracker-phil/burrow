import { parseBinding } from "./chord";

const PUNCTUATION = new Set([",", ".", "[", "]", "-", "=", "\\", ";", "'", "/", "`", "+"]);
const NAMED = new Set(["Enter", "Escape", "Tab", "Backspace", "Delete", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);
const FUNCTION_KEY = /^F(?:[1-9]|1\d|2[0-4])$/;

/** Whether a native menu item can carry `binding`: a key the menu can name, held with ⌘ or ⌃, or a function
 *  key, so an item never takes a typed character. The page's twin of `burrow_tauri::menu::menu_accelerator`,
 *  for a Shortcuts page that must refuse a key at once. */
export function menuCanCarry(binding: string): boolean {
  const chord = parseBinding(binding);
  if (!chord) return false;
  const functionKey = FUNCTION_KEY.test(chord.key);
  const nameable = /^[A-Z0-9]$/.test(chord.key) || PUNCTUATION.has(chord.key) || NAMED.has(chord.key) || functionKey;
  return nameable && (chord.mod || chord.ctrl || functionKey);
}
