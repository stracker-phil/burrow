import { contrastRatio, hexToRgb, over, type Rgb } from "./contrast";
import { mixOklch, oklchToRgb, rgbToOklch } from "./oklch";

/** Splits `a, b(c, d), e` at the commas outside parentheses. */
function splitArgs(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim());
}

const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export interface PaletteColors {
  /** The WCAG contrast of token `fg` drawn on token `bg`; a translucent `fg` is composited over `bg`. */
  (fg: string, bg: string): number;
  /** A token's color; `bg` is what a translucent value is composited over. */
  color: (token: string, bg?: Rgb) => Rgb;
}

/**
 * Resolves a palette stylesheet's tokens to colors for a contrast audit: hex, `rgb()`/`rgba()`, `var(--x)`,
 * `oklch(L C H)`, `oklch(from X L calc(c * P) h)`, `color-mix(in srgb, A P%, B)` (with `transparent`: A at P%
 * over the background) and `color-mix(in oklch, A, B P%)`. `overrides` replace tokens, as a `data-accent` rule
 * does. Anything else throws, so an audit never passes on a value it could not read.
 */
export function paletteColors(css: string, overrides: Record<string, string> = {}): PaletteColors {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");

  function token(name: string): string {
    if (name in overrides) return overrides[name];
    const found = text.match(new RegExp(`^\\s*${escaped(name)}\\s*:\\s*([^;]+);`, "m"));
    if (!found) throw new Error(`missing token ${name}`);
    return found[1].trim();
  }

  function resolve(value: string, bg?: Rgb): Rgb {
    if (value.startsWith("#")) return hexToRgb(value);
    const variable = value.match(/^var\(\s*(--[\w-]+)\s*\)$/);
    if (variable) return resolve(token(variable[1]), bg);
    const rgb = value.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/);
    if (rgb) {
      const color: Rgb = [+rgb[1] / 255, +rgb[2] / 255, +rgb[3] / 255];
      if (rgb[4] === undefined) return color;
      const alpha = rgb[5] ? +rgb[4] / 100 : +rgb[4];
      if (alpha >= 1) return color;
      if (!bg) throw new Error(`cannot resolve ${value} without a background`);
      return over(color, alpha, bg);
    }
    const relative = value.match(/^oklch\(\s*from\s+(.+?)\s+([\d.]+)\s+calc\(\s*c\s*\*\s*([\d.]+)\s*\)\s+h\s*\)$/);
    if (relative) {
      const [, chroma, hue] = rgbToOklch(resolve(relative[1], bg));
      return oklchToRgb([+relative[2], chroma * +relative[3], hue]);
    }
    const oklch = value.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)$/);
    if (oklch) return oklchToRgb([oklch[2] ? +oklch[1] / 100 : +oklch[1], +oklch[3], +oklch[4]]);
    const mixOk = value.match(/^color-mix\(\s*in oklch\s*,(.*)\)$/);
    if (mixOk) {
      const parse = (arg: string) => {
        const part = arg.match(/^(.+?)(?:\s+([\d.]+)%)?$/)!;
        return { color: resolve(part[1], bg), share: part[2] === undefined ? undefined : +part[2] / 100 };
      };
      const [a, b] = splitArgs(mixOk[1]).map(parse);
      return mixOklch(a.color, b.color, b.share ?? (a.share === undefined ? 0.5 : 1 - a.share));
    }
    const mixSrgb = value.match(/^color-mix\(\s*in srgb\s*,(.*)\)$/);
    if (mixSrgb) {
      const [first, second] = splitArgs(mixSrgb[1]);
      const share = first.match(/^(.+?)\s+([\d.]+)%$/);
      if (share && second) {
        const alpha = +share[2] / 100;
        if (second === "transparent") {
          if (!bg) throw new Error(`cannot resolve ${value} without a background`);
          return over(resolve(share[1], bg), alpha, bg);
        }
        return over(resolve(share[1], bg), alpha, resolve(second, bg));
      }
    }
    throw new Error(`cannot resolve ${value}`);
  }

  const color = (name: string, bg?: Rgb): Rgb => resolve(token(name), bg);
  const ratio = (fg: string, bg: string) => {
    const background = color(bg);
    return contrastRatio(color(fg, background), background);
  };
  return Object.assign(ratio, { color });
}
