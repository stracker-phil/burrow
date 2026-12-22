// @vitest-environment node
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");

const readText = (path: string) => readFileSync(join(root, path), "utf8");
const readJson = (path: string) => JSON.parse(readText(path));

interface MarketplaceEntry {
  name: string;
  source: string;
  version: string;
}

const pkg = readJson("package.json");
const marketplaceEntries: MarketplaceEntry[] = readJson(".claude-plugin/marketplace.json").plugins;

function workspaceVersion(): string | undefined {
  const section = readText("Cargo.toml").match(/^\[workspace\.package\]\s*\n([\s\S]*?)(?=^\[|(?![\s\S]))/m);
  return section?.[1].match(/^version\s*=\s*"([^"]+)"/m)?.[1];
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

function frontmatterName(markdown: string): string | undefined {
  const frontmatter = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  return frontmatter?.match(/^name:\s*["']?(.+?)["']?\s*$/m)?.[1];
}

const usersFolder = "/" + "Users";
const homePath = new RegExp(usersFolder + "/[A-Za-z0-9._-]+");

function newestReleaseHeading(changelog: string): string | undefined {
  return changelog.match(/^## (\d+\.\d+\.\d+)(?: \([^)]*\))?\s*$/m)?.[1];
}

function lockedVersion(lock: string, crate: string): string | undefined {
  return lock.match(new RegExp(`^name = "${crate}"\\s*\\nversion = "([^"]+)"`, "m"))?.[1];
}

const specifierPattern =/(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g;

describe("repository", () => {
  it("carries one version in package.json, Cargo.toml, plugin.json and marketplace.json", () => {
    const versions = {
      "package.json": pkg.version,
      "Cargo.toml": workspaceVersion(),
      "plugin.json": readJson("plugin/.claude-plugin/plugin.json").version,
      ...Object.fromEntries(marketplaceEntries.map((entry) => [`marketplace ${entry.name}`, entry.version])),
    };
    expect(marketplaceEntries.length).toBeGreaterThan(0);
    expect(new Set(Object.values(versions)), JSON.stringify(versions)).toEqual(new Set([pkg.version]));
  });

  it("locks burrow-core and burrow-tauri in Cargo.lock at the package.json version", () => {
    const lock = readText("Cargo.lock");
    const versions = {
      "burrow-core": lockedVersion(lock, "burrow-core"),
      "burrow-tauri": lockedVersion(lock, "burrow-tauri"),
    };
    expect(versions, "run cargo to refresh Cargo.lock after a version bump").toEqual({
      "burrow-core": pkg.version,
      "burrow-tauri": pkg.version,
    });
  });

  it("heads the newest numbered CHANGELOG.md section with the package.json version", () => {
    expect(newestReleaseHeading(readText("CHANGELOG.md"))).toBe(pkg.version);
  });

  it.each(marketplaceEntries.map((entry) => [entry.name, entry] as const))(
    "points the marketplace entry %s at a plugin folder whose manifest has the same name",
    (_name, entry) => {
      const manifest = join(entry.source, ".claude-plugin/plugin.json");
      expect(existsSync(join(root, manifest)), `${manifest} is missing`).toBe(true);
      expect(readJson(manifest).name).toBe(entry.name);
    },
  );

  it("names every skill's folder in its SKILL.md frontmatter", () => {
    const skillsDir = join(root, "plugin/skills");
    const folders = readdirSync(skillsDir).filter((name) => statSync(join(skillsDir, name)).isDirectory());
    expect(folders.length).toBeGreaterThan(0);
    for (const folder of folders) {
      const skillFile = join(skillsDir, folder, "SKILL.md");
      expect(existsSync(skillFile), `${folder}/SKILL.md is missing`).toBe(true);
      expect(frontmatterName(readFileSync(skillFile, "utf8")), `${folder}/SKILL.md`).toBe(folder);
    }
  });

  it("keeps ui/src free of Tauri imports and of relative imports leaving ui/", () => {
    const uiDir = join(root, "ui");
    const offenders = filesUnder(join(uiDir, "src"))
      .filter((file) => /\.tsx?$/.test(file))
      .flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(specifierPattern)]
          .map((match) => match[1])
          .filter((specifier) => {
            if (specifier.startsWith("@tauri-apps/")) return true;
            if (!specifier.startsWith(".")) return false;
            return relative(uiDir, resolve(dirname(file), specifier)).startsWith("..");
          })
          .map((specifier) => `${relative(root, file)}: ${specifier}`),
      );
    expect(offenders).toEqual([]);
  });

  it("imports each lucide icon by its subpath in ui/src, so an app's tests load the icons used, not all of them", () => {
    const rootImport = /^import\s+(?!type\b)[^;]*?from\s+["']lucide-react["']/gm;
    const offenders = filesUnder(join(root, "ui/src"))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => rootImport.test(readFileSync(file, "utf8")))
      .map((file) => relative(root, file));
    expect(offenders).toEqual([]);
  });

  it("marks only stylesheets as having side effects", () => {
    expect(pkg.sideEffects).toEqual(["**/*.css"]);
  });

  it("keeps ui/src/query free of Tauri imports", () => {
    const files = filesUnder(join(root, "ui/src/query")).filter((file) => /\.tsx?$/.test(file));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(specifierPattern)]
        .map((match) => match[1])
        .filter((specifier) => specifier.startsWith("@tauri-apps"))
        .map((specifier) => `${relative(root, file)}: ${specifier}`),
    );
    expect(offenders).toEqual([]);
  });

  it("keeps the query entry out of the main entry: ui/src/index.ts neither imports nor re-exports ./query", () => {
    const specifiers = [...readText("ui/src/index.ts").matchAll(specifierPattern)].map((match) => match[1]);
    expect(specifiers.length).toBeGreaterThan(0);
    expect(specifiers.filter((specifier) => /^\.\/query(\/|$)/.test(specifier))).toEqual([]);
  });

  it("keeps the markdown entry out of the main entry: ui/src/index.ts neither imports nor re-exports ./markdown", () => {
    const specifiers = [...readText("ui/src/index.ts").matchAll(specifierPattern)].map((match) => match[1]);
    expect(specifiers.length).toBeGreaterThan(0);
    expect(specifiers.filter((specifier) => /^\.\/markdown(\/|$)/.test(specifier))).toEqual([]);
  });

  it("keeps CodeMirror and Lezer imports inside ui/src/markdown", () => {
    const markdownDir = join(root, "ui/src/markdown");
    const outside = filesUnder(join(root, "ui/src")).filter(
      (file) => /\.tsx?$/.test(file) && !file.startsWith(markdownDir + "/"),
    );
    expect(outside.length).toBeGreaterThan(0);
    const offenders = outside.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(specifierPattern)]
        .map((match) => match[1])
        .filter((specifier) => specifier.startsWith("@codemirror/") || specifier.startsWith("@lezer/"))
        .map((specifier) => `${relative(root, file)}: ${specifier}`),
    );
    expect(offenders).toEqual([]);
  });

  it("keeps the testing entry out of the main entry: ui/src/index.ts neither imports nor re-exports ./testing", () => {
    const specifiers = [...readText("ui/src/index.ts").matchAll(specifierPattern)].map((match) => match[1]);
    expect(specifiers.length).toBeGreaterThan(0);
    expect(specifiers.filter((specifier) => /^\.\/testing(\/|$)/.test(specifier))).toEqual([]);
  });

  it("keeps production code under ui/src from importing vitest or the testing folder", () => {
    const uiSrc = join(root, "ui/src");
    const testingDir = join(uiSrc, "testing");
    const production = filesUnder(uiSrc).filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !/\.test\.tsx?$/.test(file) &&
        file !== join(uiSrc, "test-setup.ts") &&
        !file.startsWith(testingDir + "/"),
    );
    expect(production.length).toBeGreaterThan(0);
    const offenders = production.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(specifierPattern)]
        .map((match) => match[1])
        .filter(
          (specifier) =>
            specifier === "vitest" ||
            specifier.startsWith("vitest/") ||
            (specifier.startsWith(".") && (resolve(dirname(file), specifier) + "/").startsWith(testingDir + "/")),
        )
        .map((specifier) => `${relative(root, file)}: ${specifier}`),
    );
    expect(offenders).toEqual([]);
  });

  it("holds no path under a home folder in any tracked text file", () => {
    const binary = new Set([".png", ".jpg", ".jpeg", ".gif", ".ico", ".icns", ".woff", ".woff2", ".pdf"]);
    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
      cwd: root,
      encoding: "utf8",
    })
      .split("\n")
      .filter((file) => file && !binary.has(extname(file).toLowerCase()) && existsSync(join(root, file)));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter((file) => homePath.test(readText(file)));
    expect(offenders).toEqual([]);
  });

  it.each([
    [`${usersFolder}/ana`, "at the end of a line"],
    [`"${usersFolder}/ana"`, "before a quote"],
    [`cd ${usersFolder}/ana/project`, "with a folder after it"],
    [`${usersFolder}/ana.smith `, "with dots in the name"],
  ])("recognises the home path %s (%s)", (text) => {
    expect(homePath.test(text)).toBe(true);
  });

  it.each([
    [`${usersFolder}/`, "the bare folder"],
    [`a folder named ${usersFolder}/ alone`, "the bare folder inside a sentence"],
    ["~/Coding/Personal/app", "the generic home shorthand"],
    ["../sibling-app", "a sibling reference"],
  ])("lets %s through (%s)", (text) => {
    expect(homePath.test(text)).toBe(false);
  });

  it("exports an existing entry file and expects react and react-dom as peers", () => {
    expect(existsSync(join(root, pkg.exports["."]))).toBe(true);
    expect(Object.keys(pkg.peerDependencies)).toEqual(expect.arrayContaining(["react", "react-dom"]));
  });
});
