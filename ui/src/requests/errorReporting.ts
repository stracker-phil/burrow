import { textsOf } from "../texts";
import { toast } from "../toasts/toastStore";
import { recordUsage } from "../usage/usage";
import type { AppError } from "./appError";
import { helpersAround, type RequestHelpers } from "./requests";

export interface ErrorReportingTexts {
  /** What the log calls an error nothing caught. */
  uncaught: string;
}

const TEXTS: ErrorReportingTexts = { uncaught: "Uncaught error" };

export interface ErrorReportingOptions {
  /** The app's `toAppError` (`createErrorReader`). */
  readError: (error: unknown) => AppError;
  /** Writes one line to the app's log (its `log_error` command); a failing log never surfaces. */
  log: (line: string) => unknown;
  texts?: Partial<ErrorReportingTexts>;
}

export interface ErrorReporting extends RequestHelpers {
  /** `fail` under the name a caller without a request reads better with. */
  showError: (error: unknown, label: string) => void;
  /** For `useWindowErrors`: the message in an error toast. */
  reportUncaught: (error: unknown) => void;
}

/**
 * The app's one way to show a failure: an error toast with `label: <message>`, its kind in the usage log and
 * `label (kind)` in the app's log. The log never gets the message: Rust logged the whole error where it
 * happened, and the message may carry the owner's content. Carries the request helpers (`attempt`,
 * `succeeded`, `refusalOf`, with the field's own message from `field`).
 */
export function createErrorReporting({ readError, log, texts }: ErrorReportingOptions): ErrorReporting {
  const write = (line: string) => {
    try {
      void Promise.resolve(log(line)).catch(() => {});
    } catch {
      // The log is never worth a failure the owner sees.
    }
  };
  const show = (error: unknown, label: string | null) => {
    const { kind, message } = readError(error);
    recordUsage({ event: "error", kind });
    write(`${label ?? textsOf(TEXTS, texts).uncaught} (${kind})`);
    toast("error", label ? `${label}: ${message}` : message);
  };
  const showError = (error: unknown, label: string) => show(error, label);
  return {
    ...helpersAround(showError, (error) => readError(error).field?.message ?? null),
    showError,
    reportUncaught: (error) => show(error, null),
  };
}
