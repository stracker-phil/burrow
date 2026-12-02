const EDITABLE = 'input, textarea, [contenteditable=""], [contenteditable="true"]';

/** Suppresses the WebView's own menu (Reload, Inspect Element) outside text fields; app menus are unaffected.
 *  `editable` is a selector for the app's other editable areas (a code editor), which keep the menu too. */
export function installNativeMenuGuard(root: Document = document, editable?: string): () => void {
  const keepsMenu = editable ? `${EDITABLE}, ${editable}` : EDITABLE;
  const onMenu = (e: MouseEvent) => {
    if (e.defaultPrevented || (e.target instanceof Element && e.target.closest(keepsMenu) !== null)) return;
    e.preventDefault();
  };
  root.addEventListener("contextmenu", onMenu);
  return () => root.removeEventListener("contextmenu", onMenu);
}
