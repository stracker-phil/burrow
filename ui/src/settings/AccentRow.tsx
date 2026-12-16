import type { CSSProperties, ReactNode } from "react";
import { SYSTEM_ACCENT } from "../theme/theme";
import { capitalize, textsOf } from "../texts";
import { APPEARANCE_TEXTS, type AppearanceTexts } from "./AppearanceRow";
import { Row } from "./blocks";
import { onRadioGroupKeyDown, radioTabIndex } from "../radio/radioKeys";

/** The family's accent hues, in the order macOS lists its accent colors. */
export const ACCENT_HUES = ["orange", "gold", "red", "magenta", "purple", "indigo", "blue", "teal", "graphite"] as const;

export type AccentHue = (typeof ACCENT_HUES)[number];

/** The custom property an app's palette defines with a hue's swatch color: `--accent-hue-<hue>`. */
export const accentHueToken = (hue: string) => `--accent-hue-${hue}`;

/** The swatch tokens of the given hues, for an app's palette test: its palette must define each. */
export const accentHueTokens = (hues: readonly string[] = ACCENT_HUES) => hues.map(accentHueToken);

/** Around the color wheel, as macOS draws its multicolor choice; a gray has no place on it. */
const WHEEL = ["red", "orange", "gold", "teal", "blue", "indigo", "purple", "magenta"];

function wheelOf(hues: readonly string[]): string {
  const onWheel = WHEEL.filter((hue) => hues.includes(hue));
  const stops = onWheel.length > 1 ? onWheel : [...hues];
  return `conic-gradient(${[...stops, stops[0]].map((hue) => `var(${accentHueToken(hue)})`).join(", ")})`;
}


/** `T` is the app's accent type: its hues plus `SYSTEM_ACCENT` when the row shows the system swatch. */
export interface AccentRowProps<T extends string = string> {
  /** A hue, or `SYSTEM_ACCENT`; null while the settings load. */
  value: T | null;
  onChange: (accent: T) => void;
  /** The hues offered; the family's nine without it. */
  hues?: readonly T[];
  /** A first swatch for the macOS accent color; shown unless set to false. */
  withSystem?: boolean;
  /** What a swatch is called (a translation); the capitalized hue without one. */
  labels?: Partial<Record<string, string>>;
  /** @deprecated Use `labels`. */
  names?: Partial<Record<string, string>>;
  /** @deprecated Use `texts.accent`. */
  label?: string;
  description?: ReactNode;
  anchor?: string;
  texts?: Partial<AppearanceTexts>;
}

/** The accent as a row of swatches, the chosen one ringed; the arrow keys move the choice. A swatch takes
 *  its color from the app's palette (`accentHueToken`). */
export function AccentRow<T extends string = string>({ value, onChange, hues = ACCENT_HUES as readonly string[] as readonly T[], withSystem = true, labels, names, label, description, anchor, texts }: AccentRowProps<T>) {
  const text = textsOf(APPEARANCE_TEXTS, texts);
  const name = label ?? text.accent;
  const swatchLabels = labels ?? names;
  const swatches: { id: T; name: string; style: CSSProperties }[] = [
    ...(withSystem ? [{ id: SYSTEM_ACCENT as T, name: swatchLabels?.[SYSTEM_ACCENT] ?? text.systemAccent, style: { background: wheelOf(hues) } }] : []),
    ...hues.map((hue) => ({ id: hue, name: swatchLabels?.[hue] ?? capitalize(hue), style: { background: `var(${accentHueToken(hue)})` } })),
  ];
  const anyChecked = swatches.some((swatch) => swatch.id === value);
  return (
    <Row label={name} description={description} anchor={anchor}>
      <div className="settings-accent" role="radiogroup" aria-label={name} onKeyDown={onRadioGroupKeyDown}>
        {swatches.map((swatch, at) => (
          <button
            key={swatch.id}
            type="button"
            role="radio"
            className="settings-accent__swatch"
            style={swatch.style}
            aria-checked={value === swatch.id}
            aria-label={swatch.name}
            title={swatch.name}
            tabIndex={radioTabIndex(value === swatch.id, anyChecked, at === 0)}
            onClick={() => onChange(swatch.id)}
          />
        ))}
      </div>
    </Row>
  );
}
