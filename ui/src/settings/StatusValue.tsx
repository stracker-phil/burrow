import CircleAlert from "lucide-react/icons/circle-alert";
import CircleCheck from "lucide-react/icons/circle-check";
import CircleX from "lucide-react/icons/circle-x";
import Copy from "lucide-react/icons/copy";
import type { LucideIcon } from "lucide-react";
import { textsOf } from "../texts";
import { copyWithToast } from "../toasts/copyWithToast";

/** What a status value tells: `info` is a plain value without an icon. */
export type StatusTone = "ok" | "warning" | "error" | "info";

export interface StatusTexts {
  /** The accessible names of the tone icons. */
  ok: string;
  warning: string;
  error: string;
  /** The value's tooltip. */
  clickToCopy: string;
  /** The toast after a copy, with the row's label. */
  copied: (label: string) => string;
  copyFailed: string;
}

const TEXTS: StatusTexts = {
  ok: "OK",
  warning: "Warning",
  error: "Error",
  clickToCopy: "Click to copy",
  copied: (label) => `Copied ${label}`,
  copyFailed: "Could not copy",
};

const TONE_ICONS: Partial<Record<StatusTone, LucideIcon>> = { ok: CircleCheck, warning: CircleAlert, error: CircleX };

export interface StatusValueProps {
  /** The row's label, named in the toast. */
  label: string;
  value: string;
  tone?: StatusTone;
  /** Copied in place of `value` (the full path behind a shortened one). */
  copyText?: string;
  texts?: Partial<StatusTexts>;
}

/** A Status row's value: a click copies it and says so in a toast. Only ok, warning and error carry an icon;
 *  on hover or focus a clipboard icon takes its place, in a slot every tone keeps, so hover moves nothing. */
export function StatusValue({ label, value, tone = "info", copyText, texts }: StatusValueProps) {
  const text = textsOf(TEXTS, texts);
  const ToneIcon = TONE_ICONS[tone];
  return (
    <button type="button" className="settings-status" data-tone={tone} title={text.clickToCopy} onClick={() => void copyWithToast(copyText ?? value, text.copied(label), text.copyFailed)}>
      <span className="settings-status__icon">
        {ToneIcon && tone !== "info" && <ToneIcon className="settings-status__tone" size={14} role="img" aria-label={text[tone]} />}
        <Copy className="settings-status__copy" size={14} aria-hidden="true" />
      </span>
      <span className="settings-status__value">{value}</span>
    </button>
  );
}
