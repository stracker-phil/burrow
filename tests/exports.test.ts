// @vitest-environment node
import { readdirSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const uiSrc = join(root, "ui/src");

// Self-reference by package name goes through Node's own exports resolution.
const resolveExport = createRequire(join(root, "package.json")).resolve;

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const stylesheets = filesUnder(uiSrc)
  .filter((file) => file.endsWith(".css"))
  .map((file) => relative(uiSrc, file).split(sep).join("/"))
  .sort();

describe("package exports", () => {
  it("finds the stylesheets under ui/src to check", () => {
    expect(stylesheets).toEqual(expect.arrayContaining(["menu/menu.css", "styles/controls.css", "settings/pages.css"]));
  });

  it.each(stylesheets)("resolves @burrow/ui/%s to that file", (path) => {
    expect(resolveExport(`@burrow/ui/${path}`)).toBe(realpathSync(join(uiSrc, path)));
  });

  it("resolves @burrow/ui/testing to the testing door", () => {
    expect(resolveExport("@burrow/ui/testing")).toBe(realpathSync(join(uiSrc, "testing/index.ts")));
  });

  it("resolves @burrow/ui/query to the TanStack Query door", () => {
    expect(resolveExport("@burrow/ui/query")).toBe(realpathSync(join(uiSrc, "query/index.ts")));
  });

  it("resolves @burrow/ui/markdown to the Markdown editor door", () => {
    expect(resolveExport("@burrow/ui/markdown")).toBe(realpathSync(join(uiSrc, "markdown/index.ts")));
  });

  it("resolves @burrow/ui/styles.css to the stylesheet index", () => {
    expect(resolveExport("@burrow/ui/styles.css")).toBe(realpathSync(join(uiSrc, "styles/index.css")));
  });
});
