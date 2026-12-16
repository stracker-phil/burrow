// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const docsDir = join(root, "docs");

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

function resolveModule(from: string, specifier: string): string {
  const base = resolve(dirname(from), specifier);
  const candidates = [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")];
  const found = candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
  if (!found) throw new Error(`${relative(root, from)} re-exports ${specifier}, which does not resolve`);
  return found;
}

function exportedNames(file: string, seen = new Set<string>()): string[] {
  if (seen.has(file)) return [];
  seen.add(file);
  const source = readFileSync(file, "utf8");
  const names: string[] = [];

  for (const match of source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*["'][^"']+["'])?/g)) {
    for (const part of match[1].split(",")) {
      const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop()?.trim();
      if (name) names.push(name);
    }
  }
  for (const match of source.matchAll(
    /^export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    names.push(match[1]);
  }
  for (const match of source.matchAll(/export\s*\*\s*from\s*["']([^"']+)["']/g)) {
    names.push(...exportedNames(resolveModule(file, match[1]), seen));
  }
  return names;
}

function codeWords(markdown: string): Set<string> {
  const words = new Set<string>();
  const spans: string[] = [];
  const withoutFences = markdown.replace(/^(```|~~~)[^\n]*\n([\s\S]*?)^\1/gm, (_all, _fence, body: string) => {
    spans.push(body);
    return "";
  });
  for (const match of withoutFences.matchAll(/`([^`\n]+)`/g)) spans.push(match[1]);
  for (const span of spans) {
    for (const word of span.matchAll(/[A-Za-z_$][\w$]*/g)) words.add(word[0]);
  }
  return words;
}

function relativeLinks(markdown: string): string[] {
  const withoutCode = markdown.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1/gm, "").replace(/`[^`\n]*`/g, "");
  return [...withoutCode.matchAll(/\[[^\]]*\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)]
    .map((match) => match[1])
    .filter((target) => !/^(https?:|mailto:|#)/i.test(target))
    .map((target) => target.split("#")[0])
    .filter(Boolean);
}

const entryFiles: Record<string, string> = Object.fromEntries(
  Object.entries(pkg.exports as Record<string, string>)
    .filter(([, target]) => /\.tsx?$/.test(target) && !target.includes("*"))
    .map(([entry, target]) => [entry, join(root, target)]),
);

// docs/ui.md names the prop, text and option types of a documented component generically (`…Props`).
const genericallyNamed = /(Props|Texts|Options)$/;

const docs = filesUnder(docsDir).filter((file) => file.endsWith(".md"));

describe("docs/ui.md", () => {
  it("finds the four entry points of the package", () => {
    expect(Object.keys(entryFiles).sort()).toEqual([".", "./markdown", "./query", "./testing"]);
  });

  it.each(Object.entries(entryFiles))("describes every export of the %s entry as code", (_entry, file) => {
    const names = [...new Set(exportedNames(file))];
    expect(names.length).toBeGreaterThan(0);
    const documented = codeWords(readFileSync(join(docsDir, "ui.md"), "utf8"));
    const missing = names.filter((name) => !genericallyNamed.test(name) && !documented.has(name)).sort();
    expect(missing, `not in docs/ui.md as code: ${missing.join(", ")}`).toEqual([]);
  });
});

describe("docs links", () => {
  it("finds the Markdown pages under docs/", () => {
    expect(docs.length).toBeGreaterThan(0);
  });

  it.each(docs.map((file) => [relative(root, file), file] as const))(
    "points every relative link in %s at an existing file",
    (_name, file) => {
      const broken = relativeLinks(readFileSync(file, "utf8")).filter(
        (target) => !existsSync(resolve(dirname(file), decodeURIComponent(target))),
      );
      expect(broken, `broken links: ${broken.join(", ")}`).toEqual([]);
    },
  );
});
