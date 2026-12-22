/** The family's accent hues, in the order macOS lists its accent colors. */
export const ACCENT_HUES = ["orange", "gold", "red", "magenta", "purple", "indigo", "blue", "teal", "graphite"] as const;

export type AccentHue = (typeof ACCENT_HUES)[number];

/** The custom property an app's palette defines with a hue's swatch color: `--accent-hue-<hue>`. */
export const accentHueToken = (hue: string) => `--accent-hue-${hue}`;

/** The swatch tokens of the given hues, for an app's palette test: its palette must define each. */
export const accentHueTokens = (hues: readonly string[] = ACCENT_HUES) => hues.map(accentHueToken);
