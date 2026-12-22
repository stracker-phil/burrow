// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const src = join(root, "ui/src");
const resetFile = join(src, "testing/reset.ts");

/** Module state that is no window state: caches keyed by a live object, which go with it. */
const NOT_WINDOW_STATE: Record<string, string> = {
  "settings/reveal.ts": "a WeakMap keyed by the mounted Settings window",
  "query/invalidate.ts": "a WeakMap keyed by a query of the app's client",
  "list/useListKeys.ts": "the lists mounted now; each leaves it when it unmounts",
};

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

// A top-level `let`, or an empty collection created at the top level, that is not just a listener list.
const MUTABLE = /^(?:let\s+\w+|const\s+(?!listeners\b)\w+(?::[^=]+)?\s*=\s*(?:new\s+(?:Map|Set|WeakMap)\b[^(]*\(\s*\)|\[\s*\]))/m;

const stateful = filesUnder(src)
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith(join(src, "testing")))
  .filter((file) => file !== join(src, "test-setup.ts") && !file.includes(`${join(src, "playground")}`))
  .filter((file) => MUTABLE.test(readFileSync(file, "utf8")))
  .map((file) => relative(src, file));

/** The modules a file imports, transitively within `ui/src`, as paths relative to it. */
function reachedFrom(file: string, seen = new Set<string>()): Set<string> {
  const text = readFileSync(file, "utf8");
  for (const [, specifier] of text.matchAll(/from\s+["'](\.[^"']+)["']/g)) {
    const base = resolve(dirname(file), specifier);
    const target = [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((path) => {
      try {
        return statSync(path).isFile();
      } catch {
        return false;
      }
    });
    if (target && !seen.has(relative(src, target))) {
      seen.add(relative(src, target));
      reachedFrom(target, seen);
    }
  }
  return seen;
}

describe("window state", () => {
  it("finds the package's stateful modules", () => {
    expect(stateful).toEqual(expect.arrayContaining(["toasts/toastStore.ts", "menu/menuState.ts", "overlay/overlays.ts"]));
  });

  it("is reset by resetWindowState in every module that keeps it", () => {
    const reached = reachedFrom(resetFile);
    const missed = stateful.filter((file) => !(file in NOT_WINDOW_STATE) && !reached.has(file));
    expect(missed).toEqual([]);
  });

  it("lists no exemption for a module without module state", () => {
    expect(Object.keys(NOT_WINDOW_STATE).filter((file) => !stateful.includes(file))).toEqual([]);
  });
});
