import { toast } from "./toastStore";

/** Copies `text` to the clipboard and says so in a toast (`done`), or shows `failed` as an error toast.
 *  Resolves whether it copied. */
export async function copyWithToast(text: string, done: string, failed = "Could not copy"): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast("success", done);
    return true;
  } catch {
    toast("error", failed);
    return false;
  }
}
