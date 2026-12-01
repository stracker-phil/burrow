import { describe, expect, it } from "vitest";
import { resolveSettingsTarget, searchSettings, type SettingsPage } from "../index";

const page = (id: string, extra: Partial<SettingsPage> = {}): SettingsPage => ({ id, title: id, component: () => null, ...extra });

const ranking: SettingsPage[] = [
  page("lunch", {
    title: "Lunch",
    rows: [
      { id: "letters", title: "Sunny lunch" },
      { id: "keyword", title: "Backup", keywords: ["sync"] },
    ],
  }),
  page("devices", { title: "Devices", group: "Sync tools", rows: [{ id: "word", title: "Auto sync" }] }),
  page("cloud", { title: "Sync", rows: [{ id: "prefix", title: "Sync now" }] }),
];

const idsOf = (matches: ReturnType<typeof searchSettings>) => matches.map(({ page: hit, row }) => (row ? `${hit.id}/${row.id}` : hit.id));

describe("searchSettings", () => {
  describe("ranking", () => {
    it("gives nothing for a blank query", () => {
      expect(searchSettings(ranking, "")).toEqual([]);
      expect(searchSettings(ranking, "   ")).toEqual([]);
    });

    it("ranks a title prefix above a word start, a keyword or group match, and letters in order", () => {
      const hits = idsOf(searchSettings(ranking, "sync"));

      expect(hits.slice(0, 3)).toEqual(["cloud", "cloud/prefix", "devices/word"]);
      expect(hits.at(-1)).toBe("lunch/letters");
      expect(hits.slice(3, 5).sort()).toEqual(["devices", "lunch/keyword"]);
    });

    it("keeps page order among equal ranks and lists a page before its rows", () => {
      expect(idsOf(searchSettings(ranking, "sync"))).toEqual(["cloud", "cloud/prefix", "devices/word", "lunch/keyword", "devices", "lunch/letters"]);
    });

    it("gives nothing when no page or row matches", () => {
      expect(searchSettings(ranking, "qqqq")).toEqual([]);
    });
  });

  describe("matching", () => {
    const pages = [
      page("food", { title: "Food", rows: [{ id: "cafe", title: "Café menu", keywords: ["espresso"] }] }),
      page("travel", { title: "Travel", keywords: ["passport", "visa"], rows: [{ id: "seat", title: "Seat", keywords: ["window", "aisle"] }] }),
    ];

    it("ignores case", () => {
      expect(idsOf(searchSettings(pages, "TRAVEL"))).toContain("travel");
    });

    it("ignores accents in the title and in the query", () => {
      expect(idsOf(searchSettings(pages, "cafe"))).toEqual(["food/cafe"]);
      expect(idsOf(searchSettings(pages, "CAFÉ"))).toEqual(["food/cafe"]);
    });

    it("finds a row by one of its keywords", () => {
      expect(idsOf(searchSettings(pages, "aisle"))).toEqual(["travel/seat"]);
    });

    it("finds a page by one of its keywords", () => {
      expect(idsOf(searchSettings(pages, "passport"))).toEqual(["travel"]);
    });

    it("finds a page by its group", () => {
      const grouped = [page("one", { title: "One", group: "Workspace" })];

      expect(idsOf(searchSettings(grouped, "workspace"))).toEqual(["one"]);
    });

    it("returns the page and row objects it was given", () => {
      const [hit] = searchSettings(pages, "aisle");

      expect(hit.page).toBe(pages[1]);
      expect(hit.row).toBe(pages[1].rows?.[0]);
    });

    it("leaves out the row of a page hit", () => {
      const [hit] = searchSettings(pages, "visa");

      expect(hit.page).toBe(pages[1]);
      expect(hit.row).toBeUndefined();
    });
  });
});

describe("resolveSettingsTarget", () => {
  const pages = [
    page("general", { rows: [{ id: "language", title: "Language" }] }),
    page("accounts", {
      rows: [{ id: "work", title: "Work account" }],
      detail: { title: (id) => `Account ${id}`, component: () => null },
    }),
  ];

  it("leads a page id to that page", () => {
    expect(resolveSettingsTarget(pages, "accounts")).toEqual({ page: "accounts" });
  });

  it("leads a detail address to itself on a page that has a detail", () => {
    expect(resolveSettingsTarget(pages, "accounts/work")).toEqual({ page: "accounts/work" });
  });

  it("leads a detail address of a page without a detail to the first page", () => {
    expect(resolveSettingsTarget(pages, "general/work")).toEqual({ page: "general" });
  });

  it("leads a row id to its page and the row", () => {
    expect(resolveSettingsTarget(pages, "work")).toEqual({ page: "accounts", row: "work" });
    expect(resolveSettingsTarget(pages, "language")).toEqual({ page: "general", row: "language" });
  });

  it("leads an unknown id to the first page", () => {
    expect(resolveSettingsTarget(pages, "nowhere")).toEqual({ page: "general" });
  });

  it("leads an absent id to the first page", () => {
    expect(resolveSettingsTarget(pages, undefined)).toEqual({ page: "general" });
  });

  it("leads nowhere when there are no pages", () => {
    expect(resolveSettingsTarget([], "general")).toBeUndefined();
    expect(resolveSettingsTarget([], undefined)).toBeUndefined();
  });
});
