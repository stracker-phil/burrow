import { resetPageCommands } from "../commands/run";
import { resetAutosaves } from "../hooks/autosave";
import { closeMenu } from "../menu/menuState";
import { resetConfirm } from "../modal/confirm";
import { resetPrompt } from "../modal/prompt";
import { resetFocusFallback } from "../overlay/focusFallback";
import { resetOverlays } from "../overlay/overlays";
import { holdSettingsSearch } from "../settings/searchFocus";
import { setTimeLocale } from "../time/relative";
import { resetToasts } from "../toasts/toastStore";
import { setUsageRecorder } from "../usage/usage";

/** Forgets every piece of window state the package keeps (ADR 0009): the open menu, toasts, questions and
 *  prompts, overlays, page commands with their scopes, overrides and error handler, the focus fallback, the
 *  usage recorder, the time locale and the Settings search field. Call it after each test, beside the app's own store reset. */
export function resetWindowState() {
  closeMenu();
  resetToasts();
  resetConfirm();
  resetPrompt();
  resetOverlays();
  resetPageCommands();
  resetFocusFallback();
  setUsageRecorder(null);
  setTimeLocale(undefined);
  holdSettingsSearch(null);
  resetAutosaves();
}
