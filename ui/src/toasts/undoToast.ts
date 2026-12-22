import { toast } from "./toastStore";

/** Says what changed in a success toast with an Undo button that runs `undo`; `label` names the button in the
 *  app's language. Returns the toast's id. */
export function undoToast(message: string, undo: () => void, label = "Undo"): number {
  return toast("success", message, { label, run: undo });
}
