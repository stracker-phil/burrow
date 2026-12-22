import type { Rgb } from "./contrast";

/** `[lightness 0..1, chroma, hue in degrees 0..360]`. */
export type Oklch = [number, number, number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (c: number) => Math.min(1, Math.max(0, c));

/** An sRGB color (channels 0 to 1, as `hexToRgb` gives them) in OKLCH. */
export function rgbToOklch([r, g, b]: Rgb): Oklch {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}

/** An OKLCH color in sRGB, clamped to the gamut. */
export function oklchToRgb([L, C, h]: Oklch): Rgb {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return linear.map((c) => clamp01(fromLinear(clamp01(c)))) as Rgb;
}

// Below this chroma a color is grey and its hue means nothing, as CSS treats it as missing.
const GREY = 1e-4;

/** `color-mix(in oklch, a, b shareB)`: lightness and chroma mixed, hue along the shorter arc. */
export function mixOklch(a: Rgb, b: Rgb, shareB: number): Rgb {
  const [la, ca, ha] = rgbToOklch(a);
  const [lb, cb, hb] = rgbToOklch(b);
  let hue: number;
  if (ca < GREY) hue = hb;
  else if (cb < GREY) hue = ha;
  else {
    let delta = hb - ha;
    if (delta > 180) delta -= 360;
    else if (delta < -180) delta += 360;
    hue = (ha + delta * shareB + 360) % 360;
  }
  return oklchToRgb([la + (lb - la) * shareB, ca + (cb - ca) * shareB, hue]);
}
