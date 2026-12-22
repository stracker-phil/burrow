import { describe, expect, it } from "vitest";
import { parsePrefix, settingsPaletteRows, type PalettePrefix, type SettingsPage } from "../index";

const PREFIXES: PalettePrefix<"commands" | "recipes">[] = [
  { char: ">", mode: "commands", label: "Commands", placeholder: "Run a menu command" },
  { char: "#", mode: "recipes", label: "Recipes", placeholder: "Find a recipe" },
];

describe("parsePrefix", () => {
  it("finds the prefix typed first and trims the query after it", () => {
    const { prefix, query } = parsePrefix(">  zoom in ", PREFIXES);
    expect(prefix?.mode).toBe("commands");
    expect(query).toBe("zoom in");
  });

  it("gives no prefix and the whole trimmed text otherwise", () => {
    expect(parsePrefix(" lentil #2", PREFIXES)).toEqual({ prefix: null, query: "lentil #2" });
  });

  it("gives an empty query for the prefix alone", () => {
    expect(parsePrefix("#", PREFIXES)).toEqual({ prefix: PREFIXES[1], query: "" });
  });
});

const Page = () => null;
const PAGES: SettingsPage[] = [
  { id: "general", title: "General", component: Page, keywords: ["startup"], rows: [{ id: "general", title: "General" }, { id: "language", title: "Language" }] },
  { id: "sync", title: "Sync", component: Page, rows: [{ id: "token", title: "Access token" }] },
  { id: "shortcuts", title: "Shortcuts", component: Page, rows: [{ id: "zoom", title: "Zoom In" }] },
  { id: "about", title: "About", component: Page },
];

describe("settingsPaletteRows", () => {
  it("gives one row per page, found by its keywords and its rows' titles", () => {
    expect(settingsPaletteRows(PAGES)).toEqual([
      { id: "settings:general", page: "general", title: "Settings: General", detail: "startup, Language" },
      { id: "settings:sync", page: "sync", title: "Settings: Sync", detail: "Access token" },
      { id: "settings:shortcuts", page: "shortcuts", title: "Settings: Shortcuts" },
      { id: "settings:about", page: "about", title: "Settings: About" },
    ]);
  });

  it("takes the word before the title and the pages whose rows stay unsearched", () => {
    const rows = settingsPaletteRows(PAGES, { title: "Einstellungen", skipRowsOf: ["sync"] });
    expect(rows.map((row) => [row.title, row.detail])).toEqual([
      ["Einstellungen: General", "startup, Language"],
      ["Einstellungen: Sync", undefined],
      ["Einstellungen: Shortcuts", "Zoom In"],
      ["Einstellungen: About", undefined],
    ]);
  });
});
