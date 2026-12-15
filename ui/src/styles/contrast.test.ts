import { describe, expect, it } from "vitest";
import { contrastRatio, hexToRgb, over } from "../index";

const black = hexToRgb("#000000");
const white = hexToRgb("#ffffff");

describe("hexToRgb", () => {
  it("reads a hex color into channels from 0 to 1", () => {
    expect(hexToRgb("#ff8000")).toEqual([1, 128 / 255, 0]);
  });

  it("reads a hex color without the hash the same way", () => {
    expect(hexToRgb("ff8000")).toEqual(hexToRgb("#ff8000"));
  });

  it("reads the short form as the doubled digits", () => {
    expect(hexToRgb("#abc")).toEqual(hexToRgb("#aabbcc"));
    expect(hexToRgb("abc")).toEqual(hexToRgb("#aabbcc"));
  });

  it("reads upper case as lower case", () => {
    expect(hexToRgb("#AABBCC")).toEqual(hexToRgb("#aabbcc"));
  });

  it.each(["#abcd", "red", ""])("throws for %j", (text) => {
    expect(() => hexToRgb(text)).toThrow();
  });
});

describe("contrastRatio", () => {
  it("is 21 for black on white", () => {
    expect(contrastRatio(black, white)).toBeCloseTo(21, 5);
  });

  it("is 1 for a color against itself", () => {
    expect(contrastRatio(hexToRgb("#3a6ea5"), hexToRgb("#3a6ea5"))).toBe(1);
  });

  it("does not depend on the order of the colors", () => {
    const a = hexToRgb("#3a6ea5");
    const b = hexToRgb("#f4e9d8");

    expect(contrastRatio(a, b)).toBe(contrastRatio(b, a));
  });

  it("gives 4.54 for #767676 on white, the lightest gray that passes AA for text", () => {
    expect(contrastRatio(hexToRgb("#767676"), white)).toBeCloseTo(4.54, 1);
  });
});

describe("over", () => {
  it("is the background at alpha 0", () => {
    expect(over(black, 0, white)).toEqual(white);
  });

  it("is the color itself at alpha 1", () => {
    expect(over(black, 1, white)).toEqual(black);
  });

  it("is halfway between color and background at alpha 0.5", () => {
    expect(over(black, 0.5, white)).toEqual([0.5, 0.5, 0.5]);
  });
});
