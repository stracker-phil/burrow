let field: HTMLInputElement | null = null;

/** The mounted Settings window's search field; returns the function that lets go of it. */
export function holdSettingsSearch(input: HTMLInputElement | null): () => void {
  field = input;
  return () => {
    if (field === input) field = null;
  };
}

/** Focuses the Settings search and selects its text, as ⌘F in the window does; for a key that reaches the
 *  app outside the page (a menu item, a backend event). Says whether a Settings window is mounted. */
export function focusSettingsSearch(): boolean {
  if (!field) return false;
  field.focus();
  field.select();
  return true;
}
