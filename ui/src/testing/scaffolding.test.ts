import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { hexToRgb, PALETTE_TOKENS, accentHueTokens } from "../index";
import {
  colorLiteralProblems,
  colorLiterals,
  customProperties,
  importSpecifiers,
  mixOklch,
  oklchToRgb,
  paletteColors,
  paletteProblems,
  readSources,
  rgbToOklch,
  scrollRuleProblemsIn,
  tauriImportOffenders,
} from "./index";

const palette = (lines: string[]) => [":root {", ...lines, "}"].join("\n");

describe("rgbToOklch and oklchToRgb", () => {
  it("give white lightness 1 and black lightness 0, both without chroma", () => {
    const [lWhite, cWhite] = rgbToOklch([1, 1, 1]);
    const [lBlack, cBlack] = rgbToOklch([0, 0, 0]);
    expect(lWhite).toBeCloseTo(1, 3);
    expect(cWhite).toBeCloseTo(0, 3);
    expect(lBlack).toBeCloseTo(0, 3);
    expect(cBlack).toBeCloseTo(0, 3);
  });

  it("round-trip a color", () => {
    const teal = hexToRgb("#2a8f86");
    oklchToRgb(rgbToOklch(teal)).forEach((channel, i) => expect(channel).toBeCloseTo(teal[i], 4));
  });

  it("clamp a color outside sRGB into the gamut", () => {
    for (const channel of oklchToRgb([0.7, 0.5, 145])) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
  });
});

describe("mixOklch", () => {
  it("keeps A at a share of 0 and B at 1", () => {
    const red = hexToRgb("#d03030");
    const blue = hexToRgb("#3050d0");
    mixOklch(red, blue, 0).forEach((c, i) => expect(c).toBeCloseTo(red[i], 3));
    mixOklch(red, blue, 1).forEach((c, i) => expect(c).toBeCloseTo(blue[i], 3));
  });

  it("takes the other color's hue when one side is grey", () => {
    const [, , hue] = rgbToOklch(mixOklch([0.5, 0.5, 0.5], hexToRgb("#3050d0"), 0.5));
    expect(hue).toBeCloseTo(rgbToOklch(hexToRgb("#3050d0"))[2], 0);
  });
});

describe("paletteColors", () => {
  const css = palette([
    "--white: #ffffff;",
    "--black: #000;",
    "--bg: var(--white);",
    "/* --commented: #123456; */",
    "--veil: rgba(0, 0, 0, 0.5);",
    "--solid: rgb(255 0 0);",
    "--plain: oklch(0.6 0.1 200);",
    "--percent: oklch(60% 0.1 200);",
    "--tint: oklch(from var(--plain) 0.9 calc(c * 0.5) h);",
    "--half: color-mix(in srgb, var(--black) 50%, var(--white));",
    "--faded: color-mix(in srgb, var(--black) 50%, transparent);",
    "--mid: color-mix(in oklch, var(--black), var(--white));",
    "--odd: hsl(10 20% 30%);",
  ]);
  const colors = paletteColors(css);

  it("is 21 for black on white", () => {
    expect(colors("--black", "--bg")).toBeCloseTo(21, 5);
  });

  it("follows var() and reads hex and rgb()", () => {
    expect(colors.color("--bg")).toEqual([1, 1, 1]);
    expect(colors.color("--solid")).toEqual([1, 0, 0]);
  });

  it("composites a translucent color over the background it is drawn on", () => {
    colors.color("--veil", [1, 1, 1]).forEach((c) => expect(c).toBeCloseTo(0.5, 5));
    expect(colors("--veil", "--bg")).toBeGreaterThan(1);
    expect(colors("--veil", "--bg")).toBeLessThan(21);
  });

  it("refuses a translucent color without a background", () => {
    expect(() => colors.color("--veil")).toThrow();
    expect(() => colors.color("--faded")).toThrow();
  });

  it("reads oklch() with a number or a percentage lightness alike", () => {
    expect(colors.color("--percent")).toEqual(colors.color("--plain"));
  });

  it("gives a relative oklch() its lightness, a share of the chroma and the hue", () => {
    const [l, c, h] = rgbToOklch(colors.color("--tint"));
    const [, sourceChroma, sourceHue] = rgbToOklch(colors.color("--plain"));
    expect(l).toBeCloseTo(0.9, 2);
    expect(c).toBeCloseTo(sourceChroma * 0.5, 2);
    expect(h).toBeCloseTo(sourceHue, 0);
  });

  it("mixes in srgb by the given share and with transparent over the background", () => {
    colors.color("--half").forEach((c) => expect(c).toBeCloseTo(0.5, 5));
    colors.color("--faded", [1, 1, 1]).forEach((c) => expect(c).toBeCloseTo(0.5, 5));
  });

  it("mixes black and white in oklch to the perceptual mid grey", () => {
    expect(colors.color("--mid")[0]).toBeCloseTo(0.389, 2);
  });

  it("lets an override replace a token", () => {
    expect(paletteColors(css, { "--bg": "var(--black)" }).color("--bg")).toEqual([0, 0, 0]);
  });

  it("throws on a missing token, a commented one and a value it cannot read", () => {
    expect(() => colors.color("--nowhere")).toThrow(/missing/);
    expect(() => colors.color("--commented")).toThrow(/missing/);
    expect(() => colors.color("--odd")).toThrow(/cannot resolve/);
  });
});

describe("colorLiterals and colorLiteralProblems", () => {
  it("find hex and functional colors in a stylesheet, not in its comments", () => {
    expect(colorLiterals("a.css", "/* #ffffff */ .a { color: #fa8d3e; box-shadow: 0 0 4px rgba(0, 0, 0, 0.2); }")).toEqual(["#fa8d3e", "rgba("]);
  });

  it("find a hex in TypeScript only inside a string", () => {
    expect(colorLiterals("a.ts", 'const c = "#fa8d3e";')).toHaveLength(1);
    expect(colorLiterals("a.ts", "// see #3229\nconst label = 'Order #4711';")).toEqual([]);
  });

  it("name each file that holds one", () => {
    const files = [
      { path: "clean.css", text: ".a { color: var(--text); }" },
      { path: "dirty.css", text: ".a { color: #123; background: hsl(1 2% 3%); }" },
    ];
    expect(colorLiteralProblems(files)).toEqual(["dirty.css: #123, hsl("]);
  });
});

describe("customProperties and paletteProblems", () => {
  const complete = [...PALETTE_TOKENS, ...accentHueTokens()].map((token) => `${token}: #000;`);

  it("lists defined properties sorted, without comments", () => {
    expect(customProperties(palette(["--b: 1;", "/* --c: 2; */", "--a: 0;"]))).toEqual(["--a", "--b"]);
  });

  it("passes two palettes that define the whole contract alike", () => {
    expect(paletteProblems([{ path: "light.css", text: palette(complete) }, { path: "dark.css", text: palette(complete) }])).toEqual([]);
  });

  it("names a missing contract token and a palette that differs from the first", () => {
    const light = { path: "light.css", text: palette(complete) };
    const dark = { path: "dark.css", text: palette(complete.slice(1)) };
    const problems = paletteProblems([light, dark]);
    expect(problems).toContain(`dark.css: missing ${PALETTE_TOKENS[0]}`);
    expect(problems).toContain("dark.css: defines other properties than light.css");
  });

  it("checks against the tokens it is given", () => {
    expect(paletteProblems([{ path: "only.css", text: palette(["--own: #000;"]) }], ["--own"])).toEqual([]);
  });

  it("reports no palettes at all", () => {
    expect(paletteProblems([])).toEqual(["no palette files"]);
  });
});

describe("scrollRuleProblemsIn", () => {
  it("checks the stylesheets among the files", () => {
    const files = [
      { path: "x.css", text: ".x { overflow: auto; }" },
      { path: "x.ts", text: "const css = '.y { overflow: auto; }';" },
    ];
    expect(scrollRuleProblemsIn(files)).toHaveLength(1);
  });
});

describe("importSpecifiers and tauriImportOffenders", () => {
  it("read static, side-effect and dynamic imports", () => {
    const source = 'import { a } from "./a";\nimport "./b.css";\nconst c = await import("./c");';
    expect(importSpecifiers(source)).toEqual(["./a", "./b.css", "./c"]);
  });

  it("name a file outside the allowed ones that imports Tauri", () => {
    // Spelled in parts: the package itself may not name a Tauri import (tests/repo.test.ts).
    const tauri = ["@tauri", "apps"].join("-");
    const files = [
      { path: "/src/api/index.ts", text: `import { invoke } from "${tauri}/api/core";` },
      { path: "/src/view/List.tsx", text: `import { open } from "${tauri}/plugin-dialog";` },
      { path: "/src/view/Row.tsx", text: 'import { api } from "../api";' },
    ];
    expect(tauriImportOffenders(files, (path) => path === "/src/api/index.ts")).toEqual(["/src/view/List.tsx"]);
  });
});

describe("readSources", () => {
  const dir = mkdtempSync(join(tmpdir(), "burrow-sources-"));
  mkdirSync(join(dir, "styles"));
  writeFileSync(join(dir, "styles", "main.css"), ".a {}");
  writeFileSync(join(dir, "App.tsx"), "export {}");
  writeFileSync(join(dir, "App.test.tsx"), "test");
  writeFileSync(join(dir, "notes.md"), "# notes");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("reads the files with the endings under the folder, sorted, with their text", () => {
    expect(readSources(dir, { skip: (path) => path.includes(".test.") })).toEqual([
      { path: join(dir, "App.tsx"), text: "export {}" },
      { path: join(dir, "styles", "main.css"), text: ".a {}" },
    ]);
  });

  it("reads other endings when asked", () => {
    expect(readSources(dir, { extensions: [".md"] }).map((file) => file.text)).toEqual(["# notes"]);
  });
});
