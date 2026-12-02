import { vi, type Mock } from "vitest";

/** Each function of `A` as a Vitest mock with the same signature; other members as they are. */
export type MockedApi<A> = {
  [K in keyof A]: A[K] extends (...args: infer P) => infer R ? Mock<(...args: P) => R> : A[K];
};

/**
 * The app's `api` for tests: every function of `defaults` wrapped in `vi.fn`, so a test overrides one with
 * `mockResolvedValue` or reads its calls. `defaults` is typed as the whole API, so a command added to the
 * app's `api` without a default does not compile.
 */
export function mockApi<A extends object>(defaults: A): MockedApi<A> {
  const mocked: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(defaults)) {
    mocked[key] = typeof value === "function" ? vi.fn(value as (...args: unknown[]) => unknown) : value;
  }
  return mocked as MockedApi<A>;
}
