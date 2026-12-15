import type { DataAttributes } from "../attributes";
import type { ComponentType, ReactNode } from "react";
import { ranked } from "../rank/rank";

/** A row or group of a Settings page as the search finds it and a reveal scrolls to it. */
export interface SettingsRow {
  /** The `anchor` of its `Row` or `Group` on the page. */
  id: string;
  /** Its label or heading as shown. */
  title: string;
  /** More words the search finds it by. */
  keywords?: readonly string[];
  /** The anchor revealed while this row is not on screen (a field only another choice adds). */
  under?: string;
}

/** A Settings page as data. The window reads it on every render and never copies it, so its texts may be
 *  getters that follow a language switch. */
export interface SettingsPage {
  id: string;
  title: string;
  icon?: ReactNode;
  /** The heading it is listed under; neighbors with the same group stand together. */
  group?: string;
  /** One line under the page title. */
  intro?: ReactNode;
  /** More words the search finds the page by. */
  keywords?: readonly string[];
  component: ComponentType;
  /** What the search finds on the page. */
  rows?: readonly SettingsRow[];
  /** `data-*` attributes on the page's item in the page list (an app's automation anchors). */
  attributes?: DataAttributes;
  /** A page one level down, addressed as `<page id>/<detail id>` and opened from a `DrillRow`. */
  detail?: { title: (id: string) => string; component: ComponentType<{ id: string }> };
}

/** A search hit; without `row` the page itself matched. */
export interface SettingsMatch {
  page: SettingsPage;
  row?: SettingsRow;
}

/** Every page and row matching `query`, best first, ranked like a palette; none for a blank query. */
export function searchSettings(pages: readonly SettingsPage[], query: string): SettingsMatch[] {
  if (!query.trim()) return [];
  const entries = pages.flatMap((page): SettingsMatch[] => [{ page }, ...(page.rows ?? []).map((row) => ({ page, row }))]);
  return ranked(entries, query, ({ page, row }) =>
    row ? [row.title, (row.keywords ?? []).join(" ")] : [page.title, [page.group ?? "", ...(page.keywords ?? [])].join(" ")],
  );
}

/** Where an id leads: what the window takes as `page`, and the row to reveal there. */
export interface SettingsTarget {
  page: string;
  row?: string;
}

/** Turns the id an app is asked to open (a page, `<page>/<detail>` or a row) into the window's `page` and the
 *  row to reveal; an unknown or absent id leads to the first page. */
export function resolveSettingsTarget(pages: readonly SettingsPage[], id: string | undefined): SettingsTarget | undefined {
  if (id !== undefined && pages.some((page) => page.id === id || (page.detail && id.startsWith(`${page.id}/`)))) return { page: id };
  const holder = pages.find((page) => page.rows?.some((row) => row.id === id));
  if (holder && id !== undefined) return { page: holder.id, row: id };
  return pages[0] && { page: pages[0].id };
}

/** The page an address opens and its detail id; the first page for an unknown address. */
export function openedPage(pages: readonly SettingsPage[], address: string): { page: SettingsPage; detail?: string } | undefined {
  const exact = pages.find((page) => page.id === address);
  if (exact) return { page: exact };
  const parent = pages.find((page) => page.detail && address.startsWith(`${page.id}/`));
  if (parent) return { page: parent, detail: address.slice(parent.id.length + 1) };
  return pages[0] && { page: pages[0] };
}

/** The pages in their order, in runs that share a group. */
export function pageGroups(pages: readonly SettingsPage[]): { group: string | undefined; pages: SettingsPage[] }[] {
  const groups: { group: string | undefined; pages: SettingsPage[] }[] = [];
  for (const page of pages) {
    const last = groups.at(-1);
    if (last && last.group === page.group) last.pages.push(page);
    else groups.push({ group: page.group, pages: [page] });
  }
  return groups;
}
