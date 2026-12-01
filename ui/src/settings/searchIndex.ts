import type { SettingsRow } from "./pages";

/** The label or heading an anchored row or group shows. */
function shownTitle(element: Element): string | undefined {
  const title = element.matches(".settings-row") ? element.querySelector(".settings-row__label") : element.querySelector(":scope > .settings-group__title");
  return title?.textContent ?? undefined;
}

/** What is wrong between a rendered Settings page and its search rows, one sentence each; empty when they
 *  agree. For an app's test of every page: each anchor shown has a row with its title, each row is shown (or
 *  waits `under` a row of the page), and no anchor or row id appears twice. */
export function settingsIndexProblems(rendered: ParentNode, rows: readonly SettingsRow[]): string[] {
  const problems: string[] = [];
  const ids = rows.map((row) => row.id);
  const shown = new Set<string>();

  for (const id of new Set(ids.filter((id, at) => ids.indexOf(id) !== at))) problems.push(`The row "${id}" is listed twice.`);

  for (const element of rendered.querySelectorAll<HTMLElement>("[data-anchor]")) {
    const anchor = element.dataset.anchor ?? "";
    if (shown.has(anchor)) problems.push(`The anchor "${anchor}" is on the page twice.`);
    shown.add(anchor);
    const row = rows.find((candidate) => candidate.id === anchor);
    const title = shownTitle(element);
    if (!row) problems.push(`The page shows "${anchor}" (${title ?? "no title"}) but lists no row with that id.`);
    else if (row.title !== title) problems.push(`The row "${anchor}" is listed as "${row.title}" but shows "${title ?? ""}".`);
  }

  for (const row of rows) {
    if (row.under !== undefined && !ids.includes(row.under)) problems.push(`The row "${row.id}" waits under "${row.under}", which is not a row of the page.`);
    else if (row.under === undefined && !shown.has(row.id)) problems.push(`The page lists "${row.id}" (${row.title}) but shows no element with that anchor.`);
  }
  return problems;
}
