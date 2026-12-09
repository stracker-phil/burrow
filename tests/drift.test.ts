// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  compareLines,
  drift,
  fillNames,
  readAppNames,
  type AppNames,
} from "../plugin/skills/app-blueprint/scripts/drift";

const names: AppNames = { bundlePrefix: "com.example", slug: "daylist", product: "Daylist" };

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function tempFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "burrow-drift-"));
  folders.push(folder);
  return folder;
}

function put(root: string, path: string, content: string): void {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

describe("fillNames", () => {
  it("puts the app's names in place of the placeholders", () => {
    const filled = fillNames("__BUNDLE_PREFIX__.__app__ / __APP__ / __App__ / __app__", names);

    expect(filled).toBe("com.example.daylist / DAYLIST / Daylist / daylist");
  });

  it("writes the slug in upper case with underscores for dashes in __APP__", () => {
    const filled = fillNames("__APP___HOME", { ...names, slug: "day-list" });

    expect(filled).toBe("DAY_LIST_HOME");
  });

  it("fills a path the same way as a text", () => {
    expect(fillNames("src/__app__/__App__.md", names)).toBe("src/daylist/Daylist.md");
  });

  it("fills every occurrence of a placeholder", () => {
    expect(fillNames("__app__ and __app__", names)).toBe("daylist and daylist");
  });
});

describe("compareLines", () => {
  it("finds no lines of their own in identical text", () => {
    expect(compareLines("one\ntwo\nthree", "one\ntwo\nthree")).toEqual({ onlyTemplate: [], onlyApp: [] });
  });

  it("shows a changed line in both lists", () => {
    expect(compareLines("one\ntwo\nthree", "one\nTWO\nthree")).toEqual({
      onlyTemplate: ["two"],
      onlyApp: ["TWO"],
    });
  });

  it("shows a line only the app has in the app's list only", () => {
    expect(compareLines("one\nthree", "one\ntwo\nthree")).toEqual({ onlyTemplate: [], onlyApp: ["two"] });
  });

  it("shows a line only the template has in the template's list only", () => {
    expect(compareLines("one\ntwo\nthree", "one\nthree")).toEqual({ onlyTemplate: ["two"], onlyApp: [] });
  });

  it("treats everything after the shared lines as the side's own", () => {
    expect(compareLines("one", "one\ntwo\nthree")).toEqual({ onlyTemplate: [], onlyApp: ["two", "three"] });
  });

  describe("free text in the template", () => {
    it.each([
      ["a __FILL:__ marker", "title: __FILL: the app's title__", "title: Lists for the day"],
      ["__DESCRIPTION__", '  "description": "__DESCRIPTION__",', '  "description": "Lists for the day",'],
      ["__AUTHOR__", '  "author": "__AUTHOR__"', '  "author": "Mira Okafor"'],
    ])("lets %s match any app text in its place", (_label, templateLine, appLine) => {
      expect(compareLines(`first\n${templateLine}\nlast`, `first\n${appLine}\nlast`)).toEqual({
        onlyTemplate: [],
        onlyApp: [],
      });
    });

    it("lets a free text match an empty value", () => {
      expect(compareLines('"description": "__DESCRIPTION__",', '"description": "",')).toEqual({
        onlyTemplate: [],
        onlyApp: [],
      });
    });

    it("still needs the fixed part around the free text", () => {
      const result = compareLines('"description": "__DESCRIPTION__",', '"summary": "Lists for the day",');

      expect(result).toEqual({
        onlyTemplate: ['"description": "__DESCRIPTION__",'],
        onlyApp: ['"summary": "Lists for the day",'],
      });
    });

    it("takes characters in the fixed part literally", () => {
      const result = compareLines("v(1.0) [__FILL: note__]", "v(1x0) [anything]");

      expect(result.onlyApp).toEqual(["v(1x0) [anything]"]);
    });

    it("lets a __FILL: marker running over several lines match whatever lines the app has there", () => {
      const template = ["before", "__FILL: describe the", "steps you take", "in your own words__", "after"].join("\n");
      const app = ["before", "Install it.", "", "Open the folder.", "after"].join("\n");

      expect(compareLines(template, app)).toEqual({ onlyTemplate: [], onlyApp: [] });
    });

    it("still compares the lines after a multi-line marker", () => {
      const template = ["before", "__FILL: describe the", "steps you take", "in your own words__", "after"].join("\n");
      const app = ["before", "Install it.", "", "Open the folder.", "finally"].join("\n");

      expect(compareLines(template, app)).toEqual({ onlyTemplate: ["after"], onlyApp: ["finally"] });
    });
  });
});

describe("drift", () => {
  it("reports a template file the app lacks as missing", () => {
    const templates = tempFolder();
    const app = tempFolder();
    put(templates, "notes.md", "# Notes\n");

    expect(drift(templates, app, names)).toEqual([{ path: "notes.md", state: "missing" }]);
  });

  it("reports an equal file as same after the names are filled in", () => {
    const templates = tempFolder();
    const app = tempFolder();
    put(templates, "README.md", "# __App__\nId: __BUNDLE_PREFIX__.__app__\n");
    put(app, "README.md", "# Daylist\nId: com.example.daylist\n");

    expect(drift(templates, app, names)).toEqual([{ path: "README.md", state: "same" }]);
  });

  it("finds the app's file at the path with the placeholder filled in", () => {
    const templates = tempFolder();
    const app = tempFolder();
    put(templates, "docs/__app__-guide.md", "Guide for __App__\n");
    put(app, "docs/daylist-guide.md", "Guide for Daylist\n");

    expect(drift(templates, app, names)).toEqual([{ path: "docs/__app__-guide.md", state: "same" }]);
  });

  it("reports a different file as differs with the lines of each side", () => {
    const templates = tempFolder();
    const app = tempFolder();
    put(templates, "rules.md", "keep\nuse tabs\nend");
    put(app, "rules.md", "keep\nuse spaces\nend");

    expect(drift(templates, app, names)).toEqual([
      { path: "rules.md", state: "differs", onlyTemplate: ["use tabs"], onlyApp: ["use spaces"] },
    ]);
  });

  it("does not count free text in a template as a difference", () => {
    const templates = tempFolder();
    const app = tempFolder();
    put(templates, "package.json", '{\n  "description": "__DESCRIPTION__",\n  "author": "__AUTHOR__"\n}');
    put(app, "package.json", '{\n  "description": "Lists for the day",\n  "author": "Mira Okafor"\n}');

    expect(drift(templates, app, names)).toEqual([{ path: "package.json", state: "same" }]);
  });

  it("sorts the results by path", () => {
    const templates = tempFolder();
    const app = tempFolder();
    put(templates, "zeta.md", "z");
    put(templates, "docs/inner.md", "i");
    put(templates, "alpha.md", "a");
    put(app, "alpha.md", "a");

    expect(drift(templates, app, names).map(({ path, state }) => [path, state])).toEqual([
      ["alpha.md", "same"],
      ["docs/inner.md", "missing"],
      ["zeta.md", "missing"],
    ]);
  });

  it("reads the app's names from its Tauri config when none are given", () => {
    const templates = tempFolder();
    const app = tempFolder();
    put(app, "src-tauri/tauri.conf.json", JSON.stringify({ identifier: "com.example.daylist", productName: "Daylist" }));
    put(templates, "title.txt", "__App__");
    put(app, "title.txt", "Daylist");

    expect(drift(templates, app)).toEqual([{ path: "title.txt", state: "same" }]);
  });
});

describe("readAppNames", () => {
  it("reads the bundle prefix, the slug and the product name from the Tauri config", () => {
    const app = tempFolder();
    put(app, "src-tauri/tauri.conf.json", JSON.stringify({ identifier: "com.example.daylist", productName: "Daylist" }));

    expect(readAppNames(app)).toEqual({ bundlePrefix: "com.example", slug: "daylist", product: "Daylist" });
  });

  it("keeps every part before the last dot in the bundle prefix", () => {
    const app = tempFolder();
    put(app, "src-tauri/tauri.conf.json", JSON.stringify({ identifier: "org.example.studio.day-list", productName: "Day List" }));

    expect(readAppNames(app)).toEqual({ bundlePrefix: "org.example.studio", slug: "day-list", product: "Day List" });
  });
});
