import type { ReactNode } from "react";
import { Group, Row } from "./blocks";
import { StatusValue, type StatusTexts, type StatusTone } from "./StatusValue";

export interface DiagnosticRow {
  label: string;
  /** Under the label: what the value is for. */
  description?: string;
  value: string;
  tone?: StatusTone;
  /** Copied in place of `value` (the full path behind a shortened one). */
  copyText?: string;
  /** A control after the value: the button that fixes what the row reports. */
  action?: ReactNode;
  /** Its id in the page's `rows`, so the Settings search reveals this row itself. */
  anchor?: string;
}

export interface DiagnosticGroup {
  title: string;
  /** Its id in the page's `rows`, so the search finds the group; its rows are values, not settings. */
  anchor?: string;
  rows: readonly DiagnosticRow[];
}

export interface DiagnosticsGroupsProps {
  groups: readonly DiagnosticGroup[];
  texts?: Partial<StatusTexts>;
}

/** Settings → Status: what the app reports about itself, a group per topic; each value copies on a click and
 *  carries its tone's icon. */
export function DiagnosticsGroups({ groups, texts }: DiagnosticsGroupsProps) {
  return groups.map((group, at) => (
    <Group key={`${at}:${group.title}`} title={group.title} anchor={group.anchor} list>
      {group.rows.map((row, index) => (
        <Row key={`${index}:${row.label}`} label={row.label} description={row.description} anchor={row.anchor}>
          <StatusValue label={row.label} value={row.value} tone={row.tone} copyText={row.copyText} texts={texts} />
          {row.action}
        </Row>
      ))}
    </Group>
  ));
}
