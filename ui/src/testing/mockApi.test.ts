import { describe, expect, it } from "vitest";
import { mockApi } from "./index";

const defaults = () => ({
  greeting: "hello from the greenhouse",
  countBulbs: (box: string) => box.length,
  listBeds: async () => ["north", "south"],
});

describe("mockApi", () => {
  it("runs the default implementation of a sync function", () => {
    const api = mockApi(defaults());

    expect(api.countBulbs("tulip")).toBe(5);
  });

  it("resolves an async function with its default value", async () => {
    const api = mockApi(defaults());

    await expect(api.listBeds()).resolves.toEqual(["north", "south"]);
  });

  it("records the calls of a function", () => {
    const api = mockApi(defaults());

    api.countBulbs("crocus");
    api.countBulbs("lily");

    expect(api.countBulbs.mock.calls).toEqual([["crocus"], ["lily"]]);
  });

  it("answers with the override of mockResolvedValue", async () => {
    const api = mockApi(defaults());
    api.listBeds.mockResolvedValue(["east"]);

    await expect(api.listBeds()).resolves.toEqual(["east"]);
  });

  it("answers with the override of mockReturnValue", () => {
    const api = mockApi(defaults());
    api.countBulbs.mockReturnValue(99);

    expect(api.countBulbs("tulip")).toBe(99);
  });

  it("passes a non-function member through unchanged", () => {
    const api = mockApi(defaults());

    expect(api.greeting).toBe("hello from the greenhouse");
  });

  it("gives two mockApi calls independent mocks", () => {
    const first = mockApi(defaults());
    const second = mockApi(defaults());

    first.countBulbs.mockReturnValue(7);
    first.countBulbs("tulip");

    expect(second.countBulbs("tulip")).toBe(5);
    expect(second.countBulbs.mock.calls).toEqual([["tulip"]]);
  });
});
