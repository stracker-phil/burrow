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
  /** Shown in the card while `rows` is empty ("No open connections."); without it an empty group is left out. */
  empty?: string;
  /** A control for the whole group (Refresh), as the last row of its card. */
  action?: ReactNode;
}

export interface DiagnosticsGroupsProps {
  groups: readonly DiagnosticGroup[];
  texts?: Partial<StatusTexts>;
}

const hasContent = (group: DiagnosticGroup) => group.rows.length > 0 || group.empty !== undefined || group.action != null;

/** Settings → Status: what the app reports about itself, a group per topic; each value copies on a click and
 *  carries its tone's icon. */
export function DiagnosticsGroups({ groups, texts }: DiagnosticsGroupsProps) {
  return groups.map(
    (group, at) =>
      hasContent(group) && (
        <Group key={`${at}:${group.title}`} title={group.title} anchor={group.anchor} list>
          {group.rows.length === 0 && group.empty !== undefined && <p className="settings-group__empty">{group.empty}</p>}
          {group.rows.map((row, index) => (
            <Row key={`${index}:${row.label}`} label={row.label} description={row.description} anchor={row.anchor}>
              <StatusValue label={row.label} value={row.value} tone={row.tone} copyText={row.copyText} texts={texts} />
              {row.action}
            </Row>
          ))}
          {group.action != null && <div className="settings-group__action">{group.action}</div>}
        </Group>
      ),
  );
}
