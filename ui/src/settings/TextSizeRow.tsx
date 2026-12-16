import type { ReactNode } from "react";
import { SegmentedControl } from "../segmented/SegmentedControl";
import type { TextSize } from "../theme/theme";
import { textsOf } from "../texts";
import { APPEARANCE_TEXTS, type AppearanceTexts } from "./AppearanceRow";
import { Row } from "./blocks";

/** A step of the text size setting: its name and the sizes `applyTextSize` takes. */
export interface TextSizeStep<T extends string = string> extends TextSize {
  id: T;
}

/** The family's text sizes. */
export const TEXT_SIZES = [
  { id: "small", ui: 12, data: 11 },
  { id: "medium", ui: 13, data: 12 },
  { id: "large", ui: 15, data: 14 },
] as const satisfies readonly TextSizeStep[];

export type TextSizeName = (typeof TEXT_SIZES)[number]["id"];

export interface TextSizeRowProps<T extends string = TextSizeName> {
  /** The id of the chosen step; null while the settings load. */
  value: T | null;
  onChange: (size: T) => void;
  /** The steps offered, smallest first; `TEXT_SIZES` without it. */
  sizes?: readonly { id: T }[];
  /** What a step is called (a translation); the capitalized id without one. */
  labels?: Partial<Record<T, string>>;
  /** @deprecated Use `labels`. */
  names?: Partial<Record<T, string>>;
  /** @deprecated Use `texts.textSize`. */
  label?: string;
  description?: ReactNode;
  anchor?: string;
  texts?: Partial<AppearanceTexts>;
}

/** The text size as a segmented row. The app applies the chosen step with `applyTextSize`. */
export function TextSizeRow<T extends string = TextSizeName>({ value, onChange, sizes, labels, names, label, description, anchor, texts }: TextSizeRowProps<T>) {
  const name = label ?? textsOf(APPEARANCE_TEXTS, texts).textSize;
  // Without `sizes`, T is TextSizeName.
  const steps = sizes ?? (TEXT_SIZES as readonly { id: string }[] as readonly { id: T }[]);
  return (
    <Row label={name} description={description} anchor={anchor}>
      <SegmentedControl label={name} options={steps.map((step) => step.id)} labels={labels ?? names} value={value} onChange={onChange} />
    </Row>
  );
}
