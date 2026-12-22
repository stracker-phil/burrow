import type { ReactNode } from "react";
import { AccentSwatches } from "../accent/AccentSwatches";
import { ACCENT_HUES, accentHueToken } from "../accent/hues";
import { SYSTEM_ACCENT } from "../theme/theme";
import { textsOf } from "../texts";
import { APPEARANCE_TEXTS, type AppearanceTexts } from "./AppearanceRow";
import { Row } from "./blocks";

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
  const system = { id: SYSTEM_ACCENT as T, name: swatchLabels?.[SYSTEM_ACCENT] ?? text.systemAccent, background: wheelOf(hues.filter((hue) => hue !== SYSTEM_ACCENT)) };
  return (
    <Row label={name} description={description} anchor={anchor}>
      <AccentSwatches value={value} onChange={onChange} label={name} hues={withSystem ? [system, ...hues] : hues} labels={swatchLabels} />
    </Row>
  );
}
