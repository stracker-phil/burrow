import { useEffect, type ReactNode } from "react";
import { setPageCommandErrorHandler, type PageCommandErrorHandler } from "../commands/run";
import { ErrorBoundary, type ErrorBoundaryTexts } from "../error/ErrorBoundary";
import { MenuHost, type MenuTexts } from "../menu/MenuHost";
import { ConfirmHost, type ConfirmTexts } from "../modal/ConfirmSheet";
import { PromptHost, type PromptTexts } from "../modal/PromptSheet";
import { setFocusFallback } from "../overlay/focusFallback";
import { Toasts, type ToastTexts } from "../toasts/Toasts";
import { TooltipHost } from "../tooltip/TooltipHost";
import { useRecordedOverlays } from "../usage/usage";
import { installNativeMenuGuard } from "./nativeMenu";
import { useWindowErrors } from "./useWindowErrors";
import { trackWindowFocus } from "./windowFocus";

/** The texts of the hosts `WindowRoot` mounts, each over its English defaults. */
export interface WindowRootTexts {
  crash?: Partial<ErrorBoundaryTexts>;
  menu?: Partial<MenuTexts>;
  confirm?: Partial<ConfirmTexts>;
  prompt?: Partial<PromptTexts>;
  toasts?: Partial<ToastTexts>;
}

export interface WindowRootProps {
  children: ReactNode;
  /** What nothing caught, a thrown error or a rejected promise: `createErrorReporting`'s `reportUncaught`. */
  onError: (error: unknown) => void;
  /** A page command that threw; without it the failure goes to `onError` as an uncaught rejection. */
  onCommandError?: PageCommandErrorHandler;
  /** A crashed part's report for the app's log (`ErrorBoundary`'s `onCrash`). */
  onCrash?: (report: string) => void;
  /** Opens the log folder from the crash screen. */
  onOpenLog?: () => void;
  /** Where the keys go when an overlay closes and its opener is gone: the window's main list. */
  focusFallback?: () => void;
  /** Selector for the app's other editable areas, which keep the WebView's own menu (a code editor). */
  editable?: string;
  /** `MenuHost`'s `keyboardOpened`. */
  menuKeyboardOpened?: () => boolean;
  texts?: WindowRootTexts;
}

/**
 * What every window has around its page, so no window misses a step: the crash screen, the hosts of menus,
 * questions, prompts, toasts and tooltips, uncaught errors reported, failed page commands and the focus
 * fallback set, the WebView's own menu kept shut outside text, the page dimmed while the window is not key,
 * and sheets and popovers recorded in the usage log. Mount it once per window; the page's appearance and the
 * usage recorder stay the app's (`useAppearance`, `setUsageRecorder`).
 */
export function WindowRoot({ children, onError, onCommandError, onCrash, onOpenLog, focusFallback, editable, menuKeyboardOpened, texts = {} }: WindowRootProps) {
  useWindowErrors(onError);
  useRecordedOverlays();
  useEffect(() => trackWindowFocus(), []);
  useEffect(() => installNativeMenuGuard(document, editable), [editable]);
  // Only when given: a page part may set its own fallback, and its effect runs before this one.
  useEffect(() => {
    if (!onCommandError) return;
    setPageCommandErrorHandler(onCommandError);
    return () => setPageCommandErrorHandler(null);
  }, [onCommandError]);
  useEffect(() => {
    if (!focusFallback) return;
    setFocusFallback(focusFallback);
    return () => setFocusFallback(null);
  }, [focusFallback]);
  return (
    <>
      <ErrorBoundary onCrash={onCrash} onOpenLog={onOpenLog} texts={texts.crash}>
        {children}
      </ErrorBoundary>
      <MenuHost texts={texts.menu} keyboardOpened={menuKeyboardOpened} />
      <ConfirmHost texts={texts.confirm} />
      <PromptHost texts={texts.prompt} />
      <Toasts texts={texts.toasts} />
      <TooltipHost />
    </>
  );
}
