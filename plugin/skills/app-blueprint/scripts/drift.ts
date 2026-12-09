// Compares an app's process files with the blueprint's templates: which are missing, which match and which
// differ, by line. The align and upgrade modes judge the differences; this only finds them.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export interface AppNames {
  /** The bundle identifier's prefix (`com.example`). */
  bundlePrefix: string;
  /** The last part of the bundle identifier (`taskboard`). */
  slug: string;
  /** The product name (`Taskboard`). */
  product: string;
}

export type FileDrift =
  | { path: string; state: "missing" }
  | { path: string; state: "same" }
  | { path: string; state: "differs"; onlyTemplate: string[]; onlyApp: string[] };

/** Template text that stands for the app's own: it matches whatever the app wrote there. */
const FREE_TEXT = /__FILL:.*?__|__DESCRIPTION__|__AUTHOR__/;
const FREE_TEXT_ALL = new RegExp(FREE_TEXT.source, "g");

/** The app's names, read from its Tauri config. */
export function readAppNames(appDir: string): AppNames {
  const config = JSON.parse(readFileSync(join(appDir, "src-tauri", "tauri.conf.json"), "utf8")) as {
    identifier: string;
    productName: string;
  };
  const parts = config.identifier.split(".");
  return { bundlePrefix: parts.slice(0, -1).join("."), slug: parts[parts.length - 1], product: config.productName };
}

/** The template with the app's names in place of the placeholders. */
export function fillNames(template: string, names: AppNames): string {
  return template
    .replaceAll("__BUNDLE_PREFIX__", names.bundlePrefix)
    .replaceAll("__APP__", names.slug.toUpperCase().replaceAll("-", "_"))
    .replaceAll("__App__", names.product)
    .replaceAll("__app__", names.slug);
}

/** One matcher per template line. A line with free text matches any line in its place; a `__FILL:` marker
 *  that runs over several lines makes each of them match any line. */
function lineMatchers(lines: string[]): ((line: string) => boolean)[] {
  let inFill = false;
  return lines.map((templateLine) => {
    if (inFill) {
      inFill = !templateLine.includes("__");
      return () => true;
    }
    const open = templateLine.lastIndexOf("__FILL:");
    if (open >= 0 && !templateLine.slice(open + 7).includes("__")) {
      inFill = true;
      return () => true;
    }
    return FREE_TEXT.test(templateLine) ? freeTextMatcher(templateLine) : (line) => line === templateLine;
  });
}

/** Matches a line that has the template line's fixed text around anything in place of its free text. */
function freeTextMatcher(templateLine: string): (line: string) => boolean {
  const pattern = templateLine
    .split(FREE_TEXT_ALL)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  const regex = new RegExp(`^${pattern}$`);
  return (line) => regex.test(line);
}

/** The lines only the template has and the lines only the app has, after the longest common run of lines. */
export function compareLines(templateText: string, appText: string): { onlyTemplate: string[]; onlyApp: string[] } {
  const ours = templateText.split("\n");
  const theirs = appText.split("\n");
  const matches = lineMatchers(ours);
  const common = commonRunLengths(matches, theirs);
  const onlyTemplate: string[] = [];
  const onlyApp: string[] = [];
  let i = 0;
  let j = 0;
  while (i < ours.length && j < theirs.length) {
    if (matches[i](theirs[j])) {
      i++;
      j++;
    } else if (common[i + 1][j] >= common[i][j + 1]) {
      onlyTemplate.push(ours[i++]);
    } else {
      onlyApp.push(theirs[j++]);
    }
  }
  onlyTemplate.push(...ours.slice(i));
  onlyApp.push(...theirs.slice(j));
  return { onlyTemplate, onlyApp };
}

/** `[i][j]`: the length of the longest common run of the template's lines from `i` and the app's from `j`. */
function commonRunLengths(matches: ((line: string) => boolean)[], theirs: string[]): number[][] {
  const common = Array.from({ length: matches.length + 1 }, () => new Array<number>(theirs.length + 1).fill(0));
  for (let i = matches.length - 1; i >= 0; i--) {
    for (let j = theirs.length - 1; j >= 0; j--) {
      common[i][j] = matches[i](theirs[j]) ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  return common;
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** Every template file against the app's file at the same path, in path order. */
export function drift(templatesDir: string, appDir: string, names = readAppNames(appDir)): FileDrift[] {
  return filesUnder(templatesDir)
    .map((file) => relative(templatesDir, file))
    .sort()
    .map((path): FileDrift => {
      const appFile = join(appDir, fillNames(path, names));
      if (!existsSync(appFile)) return { path, state: "missing" };
      const templateText = fillNames(readFileSync(join(templatesDir, path), "utf8"), names);
      const { onlyTemplate, onlyApp } = compareLines(templateText, readFileSync(appFile, "utf8"));
      if (onlyTemplate.length === 0 && onlyApp.length === 0) return { path, state: "same" };
      return { path, state: "differs", onlyTemplate, onlyApp };
    });
}

function report(results: FileDrift[], withLines: boolean): string {
  return results
    .map((result) => {
      if (result.state !== "differs") return `${result.state.padEnd(8)} ${result.path}`;
      const head = `differs  ${result.path} (template ${result.onlyTemplate.length}, app ${result.onlyApp.length} lines of their own)`;
      if (!withLines) return head;
      return [head, ...result.onlyTemplate.map((line) => `  - ${line}`), ...result.onlyApp.map((line) => `  + ${line}`)].join("\n");
    })
    .join("\n");
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const appDir = args.find((arg) => !arg.startsWith("--"));
  if (!appDir) {
    console.error("Usage: bun drift.ts <app folder> [--diff]");
    process.exit(2);
  }
  console.log(report(drift(join(import.meta.dirname, "..", "templates"), appDir), args.includes("--diff")));
}
