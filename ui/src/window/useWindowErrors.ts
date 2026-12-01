import { useEffect } from "react";

/** Reports what nothing caught to the app, which shows and logs it: a thrown error as its message, a rejected
 *  promise as its reason. The browser's own "ResizeObserver loop" notice is not an error and is left out. */
export function useWindowErrors(report: (error: unknown) => void) {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      if (!e.message.startsWith("ResizeObserver loop")) report(e.message);
    };
    const onRejection = (e: PromiseRejectionEvent) => report(e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [report]);
}
