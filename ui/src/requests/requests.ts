import { toast } from "../toasts/toastStore";

export interface RequestHelperOptions {
  /** The reason in the app's words for whatever a call rejected with (its error's `message`). */
  messageOf: (error: unknown) => string;
  /** The message a rejection holds for one field (an `invalid_input` error with a field), or null. */
  fieldMessageOf?: (error: unknown) => string | null;
  /** Shows a failure; an error toast by default. An app that logs its error toasts passes its wrapper. */
  report?: (text: string) => void;
}

export interface RequestHelpers {
  /** Shows `failure: <reason>` for an error. */
  fail: (error: unknown, failure: string) => void;
  /** Awaits a call; a rejection shows as `failure: <reason>` and resolves to null. */
  attempt: <T>(call: Promise<T>, failure: string) => Promise<T | null>;
  /** Like `attempt` for a call without a value: true when it went through. */
  succeeded: (call: Promise<unknown>, failure: string) => Promise<boolean>;
  /** A commit field's answer to a rejected save (`FieldCommit`): the field's own message, which stays under the
   *  field, or for any other rejection `failure`, shown with its reason as well. */
  refusalOf: (error: unknown, failure: string) => string;
}

/** The helpers around one way of showing a failure. */
export function helpersAround(fail: RequestHelpers["fail"], fieldMessageOf?: (error: unknown) => string | null): RequestHelpers {
  return {
    fail,
    attempt: <T>(call: Promise<T>, failure: string) =>
      call.catch((error: unknown) => {
        fail(error, failure);
        return null;
      }),
    succeeded: (call, failure) =>
      call.then(
        () => true,
        (error: unknown) => {
          fail(error, failure);
          return false;
        },
      ),
    refusalOf: (error, failure) => {
      const own = fieldMessageOf?.(error);
      if (own) return own;
      fail(error, failure);
      return failure;
    },
  };
}

/** The app's helpers for calls whose failure is shown, built once from how its errors read. */
export function createRequestHelpers({ messageOf, fieldMessageOf, report = (text) => void toast("error", text) }: RequestHelperOptions): RequestHelpers {
  return helpersAround((error, failure) => report(`${failure}: ${messageOf(error)}`), fieldMessageOf);
}
