import type { CSSProperties, HTMLAttributes } from "react";
import { capitalize } from "../texts";
import { onRadioGroupKeyDown, radioTabIndex } from "../radio/radioKeys";
import { ACCENT_HUES, accentHueToken } from "./hues";

/** One swatch: its id, its name for VoiceOver and the tooltip, and its paint. */
export interface AccentSwatch<T extends string = string> {
  id: T;
  name: string;
  /** The swatch's background; the hue's palette token without it. */
  background?: string;
}

export interface AccentSwatchesProps<T extends string = string> {
  /** The chosen hue; null for none (a form whose color is not picked yet). */
  value: T | null;
  onChange: (hue: T) => void;
  /** What the group is called. */
  label: string;
  /** The hues offered; the family's nine without them. A swatch given as an object brings its own name or
   *  paint (a system swatch, a shade). A hue given twice shows once, as first given. */
  hues?: readonly (T | AccentSwatch<T>)[];
  /** What a hue's swatch is called (a translation); the capitalized hue without one. */
  labels?: Partial<Record<string, string>>;
  /** Smaller swatches, for a form row or a popover. */
  small?: boolean;
  /** `data-*` anchors on the group. */
  attributes?: HTMLAttributes<HTMLDivElement>;
}

/** A row of accent swatches, the chosen one ringed; the arrow keys move the choice, as a radio group's do. A
 *  swatch takes its color from the app's palette (`accentHueToken`), e.g. a project's or a database's color. */
export function AccentSwatches<T extends string = string>({ value, onChange, label, hues = ACCENT_HUES as readonly string[] as readonly T[], labels, small, attributes }: AccentSwatchesProps<T>) {
  const swatches = hues
    .map((hue) => (typeof hue === "string" ? { id: hue, name: labels?.[hue] ?? capitalize(hue) } : hue))
    .filter((swatch, at, all) => all.findIndex((other) => other.id === swatch.id) === at);
  const anyChecked = swatches.some((swatch) => swatch.id === value);
  return (
    <div {...attributes} className={small ? "accent-swatches accent-swatches--small" : "accent-swatches"} role="radiogroup" aria-label={label} onKeyDown={onRadioGroupKeyDown}>
      {swatches.map((swatch, at) => (
        <button
          key={swatch.id}
          type="button"
          role="radio"
          className="accent-swatches__swatch"
          style={{ background: swatch.background ?? `var(${accentHueToken(swatch.id)})` }}
          aria-checked={value === swatch.id}
          aria-label={swatch.name}
          title={swatch.name}
          tabIndex={radioTabIndex(value === swatch.id, anyChecked, at === 0)}
          onClick={() => onChange(swatch.id)}
        />
      ))}
    </div>
  );
}

export interface AccentDotProps {
  hue: string;
  /** Its paint, e.g. a shade of the hue; the hue's palette token without it. */
  color?: string;
}

/** A small filled circle in an accent hue, before a name that carries the color (a project, a database). */
export function AccentDot({ hue, color }: AccentDotProps) {
  const style: CSSProperties = { background: color ?? `var(${accentHueToken(hue)})` };
  return <span className="accent-dot" aria-hidden="true" style={style} />;
}
