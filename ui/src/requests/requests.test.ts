import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequestHelpers, resetToasts, shownToasts } from "./../index";

afterEach(() => {
  resetToasts();
});

const messageOf = (error: unknown) => (error as Error).message;

function setup(fieldMessageOf?: (error: unknown) => string | null) {
  const report = vi.fn<(text: string) => void>();
  return { report, helpers: createRequestHelpers({ messageOf, fieldMessageOf, report }) };
}

describe("attempt", () => {
  it("resolves the value of a call that succeeds", async () => {
    const { helpers, report } = setup();
    await expect(helpers.attempt(Promise.resolve(["inbox", "archive"]), "Could not load boards")).resolves.toEqual(["inbox", "archive"]);
    expect(report).not.toHaveBeenCalled();
  });

  it("resolves null and reports the failure with its reason when the call rejects", async () => {
    const { helpers, report } = setup();
    await expect(helpers.attempt(Promise.reject(new Error("disk is full")), "Could not save")).resolves.toBeNull();
    expect(report).toHaveBeenCalledWith("Could not save: disk is full");
  });
});

describe("succeeded", () => {
  it("resolves true for a call that goes through, without a report", async () => {
    const { helpers, report } = setup();
    await expect(helpers.succeeded(Promise.resolve("saved"), "Could not save")).resolves.toBe(true);
    expect(report).not.toHaveBeenCalled();
  });

  it("resolves false and reports the failure with its reason when the call rejects", async () => {
    const { helpers, report } = setup();
    await expect(helpers.succeeded(Promise.reject(new Error("disk is full")), "Could not save")).resolves.toBe(false);
    expect(report).toHaveBeenCalledWith("Could not save: disk is full");
  });
});

describe("fail", () => {
  it("reports the failure with the reason of the error", () => {
    const { helpers, report } = setup();
    helpers.fail(new Error("no connection"), "Could not sync");
    expect(report).toHaveBeenCalledWith("Could not sync: no connection");
  });
});

describe("refusalOf", () => {
  const fieldMessageOf = (error: unknown) => ((error as Error).message === "name taken" ? "That name is taken" : null);

  it("returns the message of the field without reporting", () => {
    const { helpers, report } = setup(fieldMessageOf);
    expect(helpers.refusalOf(new Error("name taken"), "Could not rename")).toBe("That name is taken");
    expect(report).not.toHaveBeenCalled();
  });

  it("reports the failure and returns it when the error has no field message", () => {
    const { helpers, report } = setup(fieldMessageOf);
    expect(helpers.refusalOf(new Error("locked"), "Could not rename")).toBe("Could not rename");
    expect(report).toHaveBeenCalledWith("Could not rename: locked");
  });

  it("reports the failure when no field messages are configured", () => {
    const { helpers, report } = setup();
    expect(helpers.refusalOf(new Error("locked"), "Could not rename")).toBe("Could not rename");
    expect(report).toHaveBeenCalledWith("Could not rename: locked");
  });
});

describe("without a report function", () => {
  it("shows the failure as an error toast", async () => {
    const helpers = createRequestHelpers({ messageOf });
    await helpers.attempt(Promise.reject(new Error("timed out")), "Could not load");
    expect(shownToasts()).toMatchObject([{ kind: "error", message: "Could not load: timed out" }]);
  });
});
