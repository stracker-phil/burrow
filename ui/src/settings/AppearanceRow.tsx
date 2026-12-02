import type { ReactNode } from "react";
import { SegmentedControl } from "../segmented/SegmentedControl";
import type { Appearance, SchemePerMode } from "../theme/theme";
import { textsOf } from "../texts";
import { Row } from "./blocks";
import { SchemeTiles } from "./SchemeTiles";

/** The English names of the Appearance rows' labels and choices. */
export interface AppearanceTexts {
  mode: string;
  /** The choice that follows macOS. */
  system: string;
  light: string;
  dark: string;
  accent: string;
  /** The accent that follows macOS. */
  systemAccent: string;
  textSize: string;
}

export const APPEARANCE_TEXTS: AppearanceTexts = {
  mode: "Mode",
  system: "Automatic",
  light: "Light",
  dark: "Dark",
  accent: "Accent color",
  systemAccent: "System",
  textSize: "Text size",
};

/** One choice of the Appearance row. */
export interface AppearanceOption<T extends string = Appearance> {
  id: T;
  label: string;
  /** What its tile shows: a scheme name, or one per mode for a choice that follows macOS. Without it the
   *  tile shows the scheme named like the id, and `system` shows light and dark. */
  scheme?: string | SchemePerMode;
}

export interface AppearanceRowProps<T extends string = Appearance> {
  /** Null while the settings load: nothing is chosen. */
  value: T | null;
  onChange: (value: T) => void;
  /** `tiles` draws a miniature window per choice, below the label. */
  look?: "segmented" | "tiles";
  /** The choices in order, to add one or rename them; Automatic, Light and Dark without it. */
  options?: readonly AppearanceOption<T>[];
  /** The row's label; "Mode" without it. */
  label?: string;
  description?: ReactNode;
  anchor?: string;
  texts?: Partial<AppearanceTexts>;
}

const FOLLOWS_SYSTEM: SchemePerMode = { light: "light", dark: "dark" };

/** The Appearance setting as a row: Automatic, Light or Dark as a segmented control or as tiles. */
export function AppearanceRow<T extends string = Appearance>({ value, onChange, look = "segmented", options, label, description, anchor, texts }: AppearanceRowProps<T>) {
  const text = textsOf(APPEARANCE_TEXTS, texts);
  const name = label ?? text.mode;
  const standard: AppearanceOption<Appearance>[] = [
    { id: "system", label: text.system },
    { id: "light", label: text.light },
    { id: "dark", label: text.dark },
  ];
  // Without `options`, T is Appearance.
  const choices = options ?? (standard as readonly AppearanceOption<string>[] as readonly AppearanceOption<T>[]);

  if (look === "tiles") {
    const tiles = choices.map((choice) => ({ ...choice, scheme: choice.scheme ?? (choice.id === "system" ? FOLLOWS_SYSTEM : choice.id) }));
    return (
      <Row label={name} description={description} anchor={anchor} stacked>
        <SchemeTiles label={name} tiles={tiles} value={value} onChange={onChange} />
      </Row>
    );
  }
  const labels = Object.fromEntries(choices.map((choice) => [choice.id, choice.label])) as Partial<Record<T, string>>;
  return (
    <Row label={name} description={description} anchor={anchor}>
      <SegmentedControl label={name} options={choices.map((choice) => choice.id)} labels={labels} value={value} onChange={onChange} />
    </Row>
  );
}

export interface SchemePickerProps<T extends string = string> {
  /** "Light mode scheme", "Dark mode scheme". */
  label: string;
  description?: ReactNode;
  anchor?: string;
  value: T | null;
  /** The schemes by the names the app's palettes key on. */
  schemes: readonly { id: T; label: string }[];
  onChange: (scheme: T) => void;
}

/** The scheme of one macOS mode as a row of tiles, each a miniature window in its scheme's colors. */
export function SchemePicker<T extends string = string>({ label, description, anchor, value, schemes, onChange }: SchemePickerProps<T>) {
  return (
    <Row label={label} description={description} anchor={anchor} stacked>
      <SchemeTiles label={label} tiles={schemes.map((scheme) => ({ ...scheme, scheme: scheme.id }))} value={value} onChange={onChange} />
    </Row>
  );
}
