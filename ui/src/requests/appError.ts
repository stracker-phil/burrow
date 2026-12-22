/** The field an `invalid_input` error is about; `message` is without the `path:` prefix. */
export interface AppErrorField {
  path: string;
  message: string;
}

/** An app's error as `burrow_core::error::ErrorJson` serializes it: `{ kind, message, field? }`. An app whose
 *  generated type adds members keeps them; the reader passes them through. */
export interface AppError<K extends string = string> {
  kind: K;
  message: string;
  field?: AppErrorField | null;
}

/** Builds the app's `toAppError`: any thrown value as an `AppError`. A value with a known kind passes through
 *  with its other members; an unknown kind, an `Error` or anything else becomes `fallback` with its message.
 *  `kinds` is a `Record` over the app's `ErrorKind`, so the compiler checks the list is complete. */
export function createErrorReader<K extends string>(kinds: Record<K, true>, fallback: NoInfer<K>): (error: unknown) => AppError<K> {
  return (error) => {
    if (typeof error !== "object" || error === null || !("message" in error)) return { kind: fallback, message: String(error) };
    const message = String(error.message);
    if ("kind" in error && Object.hasOwn(kinds, String(error.kind))) return { ...(error as AppError<K>), message };
    return { kind: fallback, message };
  };
}
