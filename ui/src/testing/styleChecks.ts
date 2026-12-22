import { PALETTE_TOKENS } from "../styles/contract";
import { accentHueTokens } from "../settings/AccentRow";
import { scrollRuleProblems } from "../styles/scrollRules";
import type { SourceFile } from "./sources";

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");

// CSS: any hex color. TS(X): only a hex inside a string literal, so "#3229" in prose or `#` in a regex pass.
const CSS_HEX = /#[0-9a-fA-F]{3,8}\b/g;
const TS_HEX = /["'`]#[0-9a-fA-F]{3,8}["'`]/g;
const FUNCTIONAL = /\b(?:rgba?|hsla?)\(/g;

/** The color literals in one file: a hex color (in TS only inside a string) or an `rgb()`/`hsl()` call. */
export function colorLiterals(path: string, text: string): string[] {
  const isCss = path.endsWith(".css");
  const scanned = isCss ? stripComments(text) : text;
  return [isCss ? CSS_HEX : TS_HEX, FUNCTIONAL].flatMap((pattern) => scanned.match(pattern) ?? []);
}

/** `path: literal, literal` for every file outside the palettes that holds a color (ADR 0010's rule for the
 *  apps: colors live in the palette files only). Pass the files without the palettes. */
export function colorLiteralProblems(files: readonly SourceFile[]): string[] {
  return files.flatMap(({ path, text }) => {
    const found = colorLiterals(path, text);
    return found.length > 0 ? [`${path}: ${found.join(", ")}`] : [];
  });
}

/** The custom properties a stylesheet defines, sorted. */
export function customProperties(css: string): string[] {
  return [...stripComments(css).matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((match) => match[1]).sort();
}

/** What is wrong with an app's palette files: one that defines another set of properties than the first, and a
 *  token of `required` (Burrow's palette contract and every accent hue by default) a file lacks. */
export function paletteProblems(palettes: readonly SourceFile[], required: readonly string[] = [...PALETTE_TOKENS, ...accentHueTokens()]): string[] {
  if (palettes.length === 0) return ["no palette files"];
  const expected = customProperties(palettes[0].text).join(" ");
  return palettes.flatMap(({ path, text }) => {
    const defined = customProperties(text);
    const own = new Set(defined);
    const problems = required.filter((token) => !own.has(token)).map((token) => `${path}: missing ${token}`);
    if (defined.join(" ") !== expected) problems.push(`${path}: defines other properties than ${palettes[0].path}`);
    return problems;
  });
}

/** `scrollRuleProblems` over every stylesheet among `files`. */
export function scrollRuleProblemsIn(files: readonly SourceFile[]): string[] {
  return files.filter(({ path }) => path.endsWith(".css")).flatMap(({ path, text }) => scrollRuleProblems(text, path));
}
