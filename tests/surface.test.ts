// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as main from "../ui/src/index";
import * as markdown from "../ui/src/markdown/index";
import * as query from "../ui/src/query/index";
import * as testing from "../ui/src/testing/index";

const root = resolve(import.meta.dirname, "..");

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const read = (file: string) => readFileSync(file, "utf8");
const mentions = (text: string, name: string) => new RegExp(`(?<![\\w$])${name.replace(/\$/g, "\\$")}(?![\\w$])`).test(text);

const doors = { "@burrow/ui": main, "@burrow/ui/markdown": markdown, "@burrow/ui/query": query, "@burrow/ui/testing": testing };
const exported = Object.entries(doors).flatMap(([door, values]) => Object.keys(values).map((name) => ({ door, name })));

describe("the public surface", () => {
  it("finds the exports of every door", () => {
    for (const door of Object.keys(doors)) expect(exported.filter((entry) => entry.door === door).length, door).toBeGreaterThan(0);
  });

  it("has a test that names every export", () => {
    const tests = [...filesUnder(join(root, "ui/src")), ...filesUnder(join(root, "tests"))]
      .filter((file) => /\.test\.tsx?$/.test(file) && !file.endsWith("surface.test.ts"))
      .map(read)
      .join("\n");
    const untested = exported.filter(({ name }) => !mentions(tests, name)).map(({ door, name }) => `${door}: ${name}`);
    expect(untested).toEqual([]);
  });

  describe("in the playground", () => {
    const playground = filesUnder(join(root, "playground"))
      .filter((file) => /\.tsx?$/.test(file) && !file.includes(`${join("playground", "check")}`))
      .map(read)
      .join("\n");
    const sources = filesUnder(join(root, "ui/src"))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .map((file) => ({ file: relative(root, file), text: read(file) }));
    const definedIn = (text: string) => [...text.matchAll(/^export function (\w+)/gm)].map((match) => match[1]);

    /** What the playground draws: what it names, and what the files of drawn components draw or call in turn. */
    function drawn(): Set<string> {
      const shown = new Set(exported.map(({ name }) => name).filter((name) => mentions(playground, name)));
      for (let grew = true; grew; ) {
        grew = false;
        for (const { text } of sources) {
          if (!definedIn(text).some((name) => shown.has(name))) continue;
          for (const { name } of exported) {
            if (!shown.has(name) && (new RegExp(`<${name}[\\s/>]`).test(text) || new RegExp(`(?<![\\w$])${name}\\(`).test(text))) {
              shown.add(name);
              grew = true;
            }
          }
        }
      }
      return shown;
    }

    const components = exported.filter(({ name, door }) => door === "@burrow/ui" && /^[A-Z][a-z]/.test(name) && typeof main[name as keyof typeof main] === "function");
    const motionHooks = Object.keys(main).filter((name) => /^use/.test(name) && sources.some(({ file, text }) => file.startsWith(join("ui", "src", "motion")) && definedIn(text).includes(name)));

    it("finds the components and the motion hooks", () => {
      expect(components.length).toBeGreaterThan(0);
      expect(motionHooks).toEqual(expect.arrayContaining(["useGlide", "useListGlide", "useHeightGlide", "useFlash", "usePresentValue"]));
    });

    it("draws every component, so check:playground clicks and hovers it", () => {
      const shown = drawn();
      expect(components.map(({ name }) => name).filter((name) => !shown.has(name))).toEqual([]);
    });

    it("uses every motion hook, so check:playground sees each glide", () => {
      const shown = drawn();
      expect(motionHooks.filter((name) => !shown.has(name))).toEqual([]);
    });
  });
});
