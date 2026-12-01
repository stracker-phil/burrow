import { describe, expect, it } from "vitest";
import { fold, matching, rankMatch, ranked } from "../index";

describe("fold", () => {
  it("drops case and accents", () => {
    expect(fold("Überweisung ÉCOLE")).toBe("uberweisung ecole");
  });
});

describe("rankMatch", () => {
  it.each<[string, string, string, number | null]>([
    ["Toggle Sidebar", "view:sidebar", "tog", 0],
    ["Toggle Sidebar", "", "side", 1],
    ["Show Sidebar", "view:sidebar", "sid", 1],
    ["Group: Sort by › Updated", "", "upd", 1],
    ["Show Sidebar", "view:sidebar", "view sid", 2],
    ["Toggle Sidebar", "View", "view sidebar", 2],
    ["Toggle Sidebar", "view:sidebar", "tsb", 3],
    ["Toggle Sidebar", "view:sidebar", "zq", null],
    ["Toggle Sidebar", "", "xyz", null],
  ])("ranks %s (detail “%s”) against “%s” as %s", (label, detail, query, expected) => {
    expect(rankMatch(label, detail, query)).toBe(expected);
  });

  it("matches everything with an empty query", () => {
    expect(rankMatch("Anything", "", "")).toBe(0);
  });

  it("finds a word through the detail text", () => {
    expect(rankMatch("Open Settings", "app:settings", "settings open")).toBe(2);
  });

  it("finds a word that only the detail has", () => {
    expect(rankMatch("Settings: Connection", "Jira site, Token", "token")).toBe(2);
  });

  it("ignores accents and case in the label", () => {
    expect(rankMatch("Überweisung", "", "uber")).toBe(0);
    expect(rankMatch("Café öffnen", "", "cafe")).toBe(0);
  });

  it("ignores spaces when matching scattered letters", () => {
    expect(rankMatch("Toggle Sidebar", "", "t sb")).toBe(3);
  });
});

describe("ranked", () => {
  const text = (label: string): [string, string] => [label, ""];

  it("puts the better match first and keeps the order of equal ones", () => {
    const items = ["Show Sidebar", "Sidebar Toggle", "Side Panel", "Inside"];

    expect(ranked(items, "side", text)).toEqual(["Sidebar Toggle", "Side Panel", "Show Sidebar", "Inside"]);
  });

  it("lists the best match first and drops entries that do not match", () => {
    const items = ["Open sidebar menu", "Sidebar", "Reload", "Side by side"];

    expect(ranked(items, "side", text)).toEqual(["Sidebar", "Side by side", "Open sidebar menu"]);
  });

  it("keeps the original order among equal ranks", () => {
    expect(ranked(["Beta view", "Alpha view", "Gamma view"], "view", text)).toEqual([
      "Beta view",
      "Alpha view",
      "Gamma view",
    ]);
  });

  it("ignores surrounding spaces, case and accents in the query", () => {
    expect(ranked(["Alpha", "Beta"], "  BET ", text)).toEqual(["Beta"]);
    expect(ranked(["Éclair"], "  ECLAIR ", text)).toEqual(["Éclair"]);
  });

  it("returns every item for an empty query", () => {
    expect(ranked(["Alpha", "Beta"], "", text)).toEqual(["Alpha", "Beta"]);
  });
});

describe("matching", () => {
  const text = (name: string): [string, string] => [name, ""];

  it("keeps the items' own order instead of putting the better match first", () => {
    const items = ["Show Sidebar", "Sidebar Toggle", "Side Panel", "Inside"];

    expect(matching(items, "side", text)).toEqual(items);
    expect(ranked(items, "side", text)).not.toEqual(items);
  });

  it("ignores case, accents and surrounding spaces in the query", () => {
    expect(matching(["Überweisung", "Beta"], "  UBER ", text)).toEqual(["Überweisung"]);
  });

  it("finds an item through its detail text", () => {
    const items: [string, string][] = [
      ["Alpha", "monthly plan"],
      ["Beta", "yearly"],
    ];

    expect(matching(items, "plan", (item) => item)).toEqual([["Alpha", "monthly plan"]]);
  });

  it("returns every item for an empty query", () => {
    expect(matching(["Alpha", "Beta"], "", text)).toEqual(["Alpha", "Beta"]);
  });

  it("returns nothing when no item matches", () => {
    expect(matching(["Alpha", "Beta"], "zq", text)).toEqual([]);
  });
});
