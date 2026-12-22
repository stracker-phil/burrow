import { afterEach, describe, expect, it } from "vitest";
import { createErrorReader, createErrorReporting, setUsageRecorder, shownToasts, type UsageEvent } from "./../index";

const KINDS = { io: true, invalid_input: true, not_found: true } as const;
const readError = createErrorReader<keyof typeof KINDS>(KINDS, "io");

afterEach(() => setUsageRecorder(null));

describe("createErrorReader", () => {
  it("passes an error of a known kind through, with its field and its extra members", () => {
    const sent = { kind: "invalid_input", message: "Name is taken", field: { path: "name", message: "is taken" }, code: 7 };
    expect(readError(sent)).toEqual(sent);
  });

  it("turns an unknown kind into the fallback with its message", () => {
    expect(readError({ kind: "quota", message: "Too many beds" })).toEqual({ kind: "io", message: "Too many beds" });
  });

  it("reads a thrown Error's message", () => {
    expect(readError(new Error("disk is full"))).toEqual({ kind: "io", message: "disk is full" });
  });

  it("reads anything else as text", () => {
    expect(readError("lost connection")).toEqual({ kind: "io", message: "lost connection" });
    expect(readError(null)).toEqual({ kind: "io", message: "null" });
    expect(readError({ kind: "io" })).toEqual({ kind: "io", message: "[object Object]" });
  });

  it("makes a non-text message text", () => {
    expect(readError({ kind: "not_found", message: 404 })).toEqual({ kind: "not_found", message: "404" });
  });
});

function setup(log: (line: string) => unknown = () => {}) {
  const lines: string[] = [];
  const events: UsageEvent[] = [];
  setUsageRecorder((event) => events.push(event));
  const reporting = createErrorReporting({
    readError,
    log: (line) => {
      lines.push(line);
      return log(line);
    },
  });
  return { reporting, lines, events };
}

const toastTexts = () => shownToasts().map((t) => `${t.kind}: ${t.message}`);

describe("createErrorReporting", () => {
  it("toasts the label with the message and logs the label with the kind, never the message", () => {
    const { reporting, lines, events } = setup();

    reporting.showError({ kind: "not_found", message: "Bed 'North corner' is gone" }, "Could not open the bed");

    expect(toastTexts()).toEqual(["error: Could not open the bed: Bed 'North corner' is gone"]);
    expect(lines).toEqual(["Could not open the bed (not_found)"]);
    expect(events).toEqual([{ event: "error", kind: "not_found" }]);
  });

  it("reports an uncaught error with its message in the toast and only its kind in the log", () => {
    const { reporting, lines } = setup();

    reporting.reportUncaught(new Error("seed list unreadable"));

    expect(toastTexts()).toEqual(["error: seed list unreadable"]);
    expect(lines).toEqual(["Uncaught error (io)"]);
  });

  it("names the uncaught error in the app's words", () => {
    const lines: string[] = [];
    const reporting = createErrorReporting({ readError, log: (line) => lines.push(line), texts: { uncaught: "Unerwarteter Fehler" } });
    reporting.reportUncaught("boom");
    expect(lines).toEqual(["Unerwarteter Fehler (io)"]);
  });

  it("shows the error although the log rejects or throws", async () => {
    const rejecting = setup(() => Promise.reject(new Error("log is gone")));
    rejecting.reporting.showError("lost", "Could not save");
    const throwing = setup(() => {
      throw new Error("log is gone");
    });
    throwing.reporting.showError("lost", "Could not load");
    await Promise.resolve();

    expect(toastTexts()).toEqual(["error: Could not save: lost", "error: Could not load: lost"]);
  });

  it("resolves attempt to null and shows the failure", async () => {
    const { reporting, lines } = setup();

    await expect(reporting.attempt(Promise.reject(new Error("disk is full")), "Could not save")).resolves.toBeNull();

    expect(toastTexts()).toEqual(["error: Could not save: disk is full"]);
    expect(lines).toEqual(["Could not save (io)"]);
  });

  it("resolves succeeded to whether the call went through", async () => {
    const { reporting } = setup();
    await expect(reporting.succeeded(Promise.resolve(), "Could not save")).resolves.toBe(true);
    await expect(reporting.succeeded(Promise.reject(new Error("no")), "Could not save")).resolves.toBe(false);
    expect(toastTexts()).toEqual(["error: Could not save: no"]);
  });

  it("answers a field's refusal with the field's own message and shows nothing", () => {
    const { reporting, lines } = setup();
    const refusal = { kind: "invalid_input", message: "name: is taken", field: { path: "name", message: "is taken" } };

    expect(reporting.refusalOf(refusal, "Could not rename")).toBe("is taken");
    expect(toastTexts()).toEqual([]);
    expect(lines).toEqual([]);
  });

  it("answers any other refusal with the failure and shows it", () => {
    const { reporting } = setup();
    expect(reporting.refusalOf(new Error("disk is full"), "Could not rename")).toBe("Could not rename");
    expect(toastTexts()).toEqual(["error: Could not rename: disk is full"]);
  });
});
