import type { StatusTone } from "./StatusValue";

/** A Status page row as `burrow_core::status::StatusRow` sends it; an app's generated types name this one. The
 *  page maps `command` to the row's `action` button for `DiagnosticsGroups`. */
export interface StatusRow {
  label: string;
  description?: string;
  value: string;
  tone: StatusTone;
  /** A bus command the page offers as a button beside the value. */
  command?: string;
  commandLabel?: string;
  copyText?: string;
  /** Its id in the page's `rows`, so the Settings search reveals the row itself. */
  anchor?: string;
}

/** A group of `StatusRow`s as `burrow_core::status::StatusGroup` sends it. */
export interface StatusGroup {
  title: string;
  rows: StatusRow[];
}
