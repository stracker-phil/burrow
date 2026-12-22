import { describe, expect, it } from "vitest";
import { classNames, formatBytes, formatCount, plural } from "../index";

describe("formatCount", () => {
  it("groups thousands with commas", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(12345)).toBe("12,345");
    expect(formatCount(1234567)).toBe("1,234,567");
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [512, "512 B"],
    [1023, "1023 B"],
    [1024, "1.0 KB"],
    [1536, "1.5 KB"],
    [12.3 * 1024 * 1024, "12.3 MB"],
    [5 * 1024 ** 3, "5.0 GB"],
    [2 * 1024 ** 5, "2048.0 TB"],
  ])("writes %d as %s", (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });
});

describe("plural", () => {
  it("takes the singular for one and the plural otherwise", () => {
    expect(plural(1, "recipe", "recipes")).toBe("1 recipe");
    expect(plural(0, "recipe", "recipes")).toBe("0 recipes");
    expect(plural(1204, "recipe", "recipes")).toBe("1,204 recipes");
  });
});

describe("classNames", () => {
  it("joins the names that are set", () => {
    expect(classNames("row", false, undefined, null, "", "row--wide")).toBe("row row--wide");
  });
});
