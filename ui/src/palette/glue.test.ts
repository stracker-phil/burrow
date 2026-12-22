import { describe, expect, it } from "vitest";
import { menuPaletteRows, parsePrefix, settingsPaletteRows, type MenuCommand, type PalettePrefix, type SettingsPage } from "../index";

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

const COMMANDS: MenuCommand[] = [
  { menu: "File", label: "New Recipe", command: "recipe:new", key: "Mod+N", enabled: true },
  { menu: "File", label: "Delete Recipe", command: "recipe:delete", key: "Mod+Backspace", enabled: false },
  { menu: "View", label: "Command Palette…", command: "palette:open", key: "Mod+K", enabled: true },
  { menu: "View", label: "Sidebar", command: "view:sidebar", key: null, enabled: true, checked: true },
  { menu: "View", label: "Compact Rows", command: "view:compact", key: null, enabled: true, checked: false },
];

describe("menuPaletteRows", () => {
  it("gives one row per enabled command in menu order, its menu as the detail and its key as key caps", () => {
    expect(menuPaletteRows(COMMANDS)).toEqual([
      { id: "recipe:new", command: "recipe:new", menu: "File", title: "New Recipe", detail: "File", keys: "⌘N" },
      { id: "palette:open", command: "palette:open", menu: "View", title: "Command Palette…", detail: "View", keys: "⌘K" },
      { id: "view:sidebar", command: "view:sidebar", menu: "View", title: "Sidebar", detail: "View", checked: true },
      { id: "view:compact", command: "view:compact", menu: "View", title: "Compact Rows", detail: "View", checked: false },
    ]);
  });

  it("leaves out the commands it is told to and keeps the ones the app chooses", () => {
    const rows = menuPaletteRows(COMMANDS, { leaveOut: ["palette:open"], keep: (command) => command.menu === "File" });
    expect(rows.map((row) => [row.command, row.title])).toEqual([
      ["recipe:new", "New Recipe"],
      ["recipe:delete", "Delete Recipe"],
    ]);
  });
});
