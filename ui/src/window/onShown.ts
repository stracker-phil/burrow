import { isDocumentVisible } from "./documentVisible";

/** Calls `callback` each time the window shows again (from the Dock, unminimized): a reload of what may have
 *  changed meanwhile. Returns the function that stops it. */
export function onShown(callback: () => void): () => void {
  const whenShown = () => {
    if (isDocumentVisible()) callback();
  };
  document.addEventListener("visibilitychange", whenShown);
  return () => document.removeEventListener("visibilitychange", whenShown);
}
