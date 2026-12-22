import type { DiagnosticGroup } from "./DiagnosticsGroups";
import type { StatusGroup } from "./statusRows";

/** Rust's Status groups (`burrow_core::status`) for `DiagnosticsGroups`: a row's `command` becomes a button
 *  labelled `commandLabel` that calls `onRunCommand(command)`; the app runs it on its bus and reads the groups
 *  again. */
export function statusDiagnostics(groups: readonly StatusGroup[], onRunCommand: (command: string) => unknown): DiagnosticGroup[] {
  return groups.map((group) => ({
    ...group,
    rows: group.rows.map(({ command, commandLabel, ...row }) => ({
      ...row,
      action:
        command && commandLabel ? (
          <button type="button" className="btn" onClick={() => void onRunCommand(command)}>
            {commandLabel}
          </button>
        ) : undefined,
    })),
  }));
}
