import { describe, expect, it } from "vitest";
import { fold, matching, rankIndex, rankMatch, ranked } from "../index";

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

  it("folds the query itself, so a typed query needs no fold first", () => {
    expect(rankMatch("Toggle Sidebar", "", "Tog")).toBe(0);
    expect(rankMatch("Café öffnen", "", "  CAFÉ ")).toBe(0);
  });

  it("matches scattered letters beyond the basic plane", () => {
    expect(rankMatch("🍎 Apple pie", "", "🍎pie")).toBe(3);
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

describe("rankIndex", () => {
  const items = ["Show Sidebar", "Sidebar Toggle", "Side Panel", "Inside", "Reload"];
  const text = (label: string): [string, string] => [label, ""];

  it("ranks like ranked for every query asked of it", () => {
    const index = rankIndex(items, text);

    for (const query of ["side", "  SIDE ", "rel", "tsb", "", "zq"]) expect(index.ranked(query)).toEqual(ranked(items, query, text));
  });

  it("keeps the items' own order in matching", () => {
    const index = rankIndex(items, text);

    expect(index.matching("side")).toEqual(["Show Sidebar", "Sidebar Toggle", "Side Panel", "Inside"]);
  });

  it("ranks 5,000 items for ten queries within a bound", () => {
    const many = Array.from({ length: 5000 }, (_, i) => `Project ${i} – Café Nummer ${i % 97}`);
    const index = rankIndex(many, text);
    const started = performance.now();

    for (const query of ["p", "pr", "pro", "proj", "proje", "projec", "project", "project 4", "project 49", "cafe"]) index.ranked(query);

    expect(performance.now() - started).toBeLessThan(500);
  });
});
