// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PALETTE_TOKENS, scrollRuleProblems } from "../ui/src/index";

const root = resolve(import.meta.dirname, "..");
const stylesDir = join(root, "ui/src/styles");

const readText = (path: string) => readFileSync(path, "utf8");
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const cssFiles = filesUnder(join(root, "ui/src")).filter((file) => file.endsWith(".css"));
const sources = cssFiles.map((file) => ({ file: relative(root, file), css: stripComments(readText(file)) }));

/** The CSS named colors; `transparent` and `currentColor` are no palette color. */
const NAMED_COLORS = [
  "aliceblue", "antiquewhite", "aqua", "aquamarine", "azure", "beige", "bisque", "black", "blanchedalmond",
  "blue", "blueviolet", "brown", "burlywood", "cadetblue", "chartreuse", "chocolate", "coral", "cornflowerblue",
  "cornsilk", "crimson", "cyan", "darkblue", "darkcyan", "darkgoldenrod", "darkgray", "darkgreen", "darkgrey",
  "darkkhaki", "darkmagenta", "darkolivegreen", "darkorange", "darkorchid", "darkred", "darksalmon",
  "darkseagreen", "darkslateblue", "darkslategray", "darkslategrey", "darkturquoise", "darkviolet", "deeppink",
  "deepskyblue", "dimgray", "dimgrey", "dodgerblue", "firebrick", "floralwhite", "forestgreen", "fuchsia",
  "gainsboro", "ghostwhite", "gold", "goldenrod", "gray", "green", "greenyellow", "grey", "honeydew", "hotpink",
  "indianred", "indigo", "ivory", "khaki", "lavender", "lavenderblush", "lawngreen", "lemonchiffon", "lightblue",
  "lightcoral", "lightcyan", "lightgoldenrodyellow", "lightgray", "lightgreen", "lightgrey", "lightpink",
  "lightsalmon", "lightseagreen", "lightskyblue", "lightslategray", "lightslategrey", "lightsteelblue",
  "lightyellow", "lime", "limegreen", "linen", "magenta", "maroon", "mediumaquamarine", "mediumblue",
  "mediumorchid", "mediumpurple", "mediumseagreen", "mediumslateblue", "mediumspringgreen", "mediumturquoise",
  "mediumvioletred", "midnightblue", "mintcream", "mistyrose", "moccasin", "navajowhite", "navy", "oldlace",
  "olive", "olivedrab", "orange", "orangered", "orchid", "palegoldenrod", "palegreen", "paleturquoise",
  "palevioletred", "papayawhip", "peachpuff", "peru", "pink", "plum", "powderblue", "purple", "rebeccapurple",
  "red", "rosybrown", "royalblue", "saddlebrown", "salmon", "sandybrown", "seagreen", "seashell", "sienna",
  "silver", "skyblue", "slateblue", "slategray", "slategrey", "snow", "springgreen", "steelblue", "tan", "teal",
  "thistle", "tomato", "turquoise", "violet", "wheat", "white", "whitesmoke", "yellow", "yellowgreen",
];
const hexColor = String.raw`#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])`;
const colorFunction = String.raw`(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklch|oklab|color)\(`;
const colorLiteralPattern = new RegExp(
  [hexColor, colorFunction, String.raw`(?<![\w.#-])(?:${NAMED_COLORS.join("|")})(?![\w-])`].join("|"),
  "gi",
);
// In code a hue's name ("red", "teal") is an id, not a paint, so only hex values and color functions count.
const codeColorPattern = new RegExp(`["'\`][^"'\`\n]*?(?:${hexColor}|${colorFunction})`, "g");
const readPattern = /var\(\s*(--[\w-]+)/g;
const definitionPattern = /(?<![\w-])(--[\w-]+)\s*:/g;

const definedIn = (css: string) => new Set([...css.matchAll(definitionPattern)].map((match) => match[1]));
const palette: readonly string[] = PALETTE_TOKENS;

describe("shared stylesheets", () => {
  it("finds the shared stylesheets", () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  it("hold no color literal", () => {
    const offenders = sources.flatMap(({ file, css }) =>
      [...css.matchAll(colorLiteralPattern)].map((match) => `${file}: ${match[0]}`),
    );
    expect(offenders).toEqual([]);
  });

  it("set no color literal in a component's inline style or editor theme", () => {
    // Color math (`paletteColors.ts`) and the style checks in `testing/` handle colors by design.
    const painting = filesUnder(join(root, "ui/src"))
      .filter((file) => !/\.test\.tsx?$/.test(file))
      .filter((file) => file.endsWith(".tsx") || (file.endsWith(".ts") && readText(file).includes("EditorView.theme(")));
    expect(painting.length).toBeGreaterThan(0);
    const offenders = painting.flatMap((file) => [...readText(file).matchAll(codeColorPattern)].map((match) => `${relative(root, file)}: ${match[0]}`));
    expect(offenders).toEqual([]);
  });

  it("read only palette tokens or custom properties some shared stylesheet defines", () => {
    const defined = new Set(sources.flatMap(({ css }) => [...definedIn(css)]));
    const unknown = sources.flatMap(({ file, css }) =>
      [...new Set([...css.matchAll(readPattern)].map((match) => match[1]))]
        .filter((name) => !palette.includes(name) && !defined.has(name))
        .map((name) => `${file}: ${name}`),
    );
    expect(unknown).toEqual([]);
  });

  it("define no palette token, which belongs to the app", () => {
    const offenders = sources.flatMap(({ file, css }) =>
      [...definedIn(css)].filter((name) => palette.includes(name)).map((name) => `${file}: ${name}`),
    );
    expect(offenders).toEqual([]);
  });

  it("show a state by an attribute, never by a BEM modifier class", () => {
    const stateModifier = /\.[a-z][\w-]*--(?:active|open|selected|checked|disabled|gone|hidden|pressed|expanded|loading|busy|focused|current)(?![\w-])/g;
    const offenders = sources.flatMap(({ file, css }) =>
      [...new Set([...css.matchAll(stateModifier)].map((match) => match[0]))].map((selector) => `${file}: ${selector}`),
    );
    expect(offenders).toEqual([]);
  });

  it("change no layout on hover: a hover rule sets color, opacity or visibility, never size or place", () => {
    const layout = /(?:^|;|\{)\s*(display|width|height|min-width|max-width|margin[\w-]*|padding[\w-]*|position|inset|top|left|right|bottom|flex[\w-]*|gap|font-size|font-weight|border-width|line-height)\s*:/;
    const offenders = sources.flatMap(({ file, css }) =>
      [...css.matchAll(/([^{}]*:hover[^{}]*)\{([^}]*)\}/g)]
        .filter((rule) => layout.test(`;${rule[2]}`))
        .map((rule) => `${file}: ${rule[1].trim()}`),
    );
    expect(offenders).toEqual([]);
  });

  it("name no bare state class: window and motion states are attributes", () => {
    const bare = /\.(?:window-blurred|restyling|motion-off|flash)(?![\w-])/g;
    const offenders = sources.flatMap(({ file, css }) => [...css.matchAll(bare)].map((match) => `${file}: ${match[0]}`));
    expect(offenders).toEqual([]);
  });

  it("follow the scroll rule: native overlay scrollbars and every scrolling box a .scroller", () => {
    const problems = sources.flatMap(({ file, css }) => scrollRuleProblems(css, file));
    expect(problems).toEqual([]);
  });

  describe("the layer", () => {
    const indexFile = relative(root, join(stylesDir, "index.css"));
    const layered = sources.filter(({ file }) => file !== indexFile);
    const opening = "@layer burrow {";

    const closesEarly = (css: string) => {
      let depth = 0;
      let opened = false;
      for (let i = 0; i < css.length; i++) {
        if (css[i] === "{") {
          depth++;
          opened = true;
        }
        if (css[i] === "}") depth--;
        if (depth < 0) return true;
        if (opened && depth === 0 && i < css.length - 1) return true;
      }
      return depth !== 0;
    };

    it("finds stylesheets besides index.css", () => {
      expect(layered.length).toBeGreaterThan(0);
    });

    it("holds every other stylesheet's rules in one @layer burrow block", () => {
      const offenders = layered
        .filter(({ css }) => {
          const text = css.trim();
          return !text.startsWith(opening) || !text.endsWith("}") || closesEarly(text);
        })
        .map(({ file }) => file);
      expect(offenders).toEqual([]);
    });

    it("lets index.css hold only @import lines", () => {
      const index = sources.find(({ file }) => file === indexFile);
      const lines = (index?.css ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.filter((line) => !/^@import\s+["'][^"']+["'][^;{}]*;$/.test(line))).toEqual([]);
    });
  });

  describe("index.css", () => {
    const index =stripComments(readText(join(stylesDir, "index.css")));
    const imported = [...index.matchAll(/@import\s+["']([^"']+)["']/g)].map((match) => match[1]);

    it("imports every other stylesheet under ui/src, a component's own included", () => {
      const others = cssFiles.filter((file) => file !== join(stylesDir, "index.css"));
      expect(others.length).toBeGreaterThan(0);
      const missing = others.filter((file) => !imported.some((path) => resolve(stylesDir, path) === file));
      expect(missing.map((file) => relative(root, file))).toEqual([]);
    });

    it("imports only files that exist", () => {
      const missing = imported.filter((path) => !existsSync(resolve(stylesDir, path)));
      expect(missing).toEqual([]);
    });
  });
});

describe("shared stylesheet rules", () => {
  it("name no Inter font in --font-ui", () => {
    const base = stripComments(readText(join(stylesDir, "base.css")));
    const declaration = base.match(/--font-ui\s*:([^;]*);/)?.[1];

    expect(declaration).toBeDefined();
    expect(declaration).not.toMatch(/inter(?![\w-])/i);
  });

  describe("under reduced motion", () => {
    const reducedBlocks = (css: string) => {
      const blocks: string[] = [];
      for (const match of css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/g)) {
        let depth = 1;
        let at = match.index + match[0].length;
        const start = at;
        while (depth > 0 && at < css.length) {
          if (css[at] === "{") depth++;
          if (css[at] === "}") depth--;
          at++;
        }
        blocks.push(css.slice(start, at - 1));
      }
      return blocks.join("\n");
    };
    const reduced = (file: string) => reducedBlocks(stripComments(readText(join(root, file))));

    it("let rise-in only fade", () => {
      const rise = reduced("ui/src/styles/motion.css").match(/@keyframes\s+rise-in\s*\{([\s\S]*?\})\s*\}/)?.[1];

      expect(rise).toBeDefined();
      expect(rise).not.toMatch(/transform/);
    });

    it("stop the switch knob's glide", () => {
      expect(reduced("ui/src/styles/controls.css")).toMatch(/\.switch::after\s*\{[^}]*transition\s*:\s*none/);
    });

    it("keep a mark on a flashed or found row", () => {
      const css = reduced("ui/src/styles/motion.css") + reduced("ui/src/settings/settings.css");

      expect(css).not.toMatch(/animation\s*:\s*none/);
    });
  });

  it("keep a disabled control inside a disabled settings row at full opacity", () => {
    const settings = stripComments(readText(join(root, "ui/src/settings/settings.css")));
    const rule = settings.match(/\.settings-row\[data-disabled\]\s+\.settings-row__control\s+:disabled\s*\{([^}]*)\}/)?.[1];

    expect(rule).toBeDefined();
    expect(rule).toMatch(/opacity\s*:\s*1\s*;?/);
  });
});

describe("PALETTE_TOKENS", () => {
  it("lists no token twice", () => {
    const duplicates = palette.filter((name, index) => palette.indexOf(name) !== index);
    expect(duplicates).toEqual([]);
  });

  it("starts every entry with two dashes", () => {
    expect(palette.length).toBeGreaterThan(0);
    expect(palette.filter((name) => !name.startsWith("--"))).toEqual([]);
  });

  it("lists only tokens some shared stylesheet reads", () => {
    const read = new Set(sources.flatMap(({ css }) => [...css.matchAll(readPattern)].map((match) => match[1])));
    expect(palette.filter((name) => !read.has(name))).toEqual([]);
  });
});

describe("playground palette", () => {
  const css = stripComments(readText(join(root, "playground/palette.css")));
  const darkSelector = ':root[data-scheme="dark"]';
  const split = css.indexOf(darkSelector);
  const blocks = {
    light: split === -1 ? css : css.slice(0, split),
    dark: split === -1 ? "" : css.slice(split),
  };

  it("has a dark block", () => {
    expect(split).toBeGreaterThan(-1);
  });

  it.each(Object.entries(blocks))("defines every palette token in its %s block", (_scheme, block) => {
    const defined = definedIn(block);
    expect(palette.filter((name) => !defined.has(name))).toEqual([]);
  });
});

describe("package.json exports", () => {
  it('points "./styles.css" at an existing file', () => {
    const target = JSON.parse(readText(join(root, "package.json"))).exports["./styles.css"];
    expect(typeof target).toBe("string");
    expect(existsSync(join(root, target))).toBe(true);
  });
});
