// Lists the Tauri commands an app registers that no page code names.
// A command counts as called when its name appears as a string literal in `src/` outside tests and mocks;
// a dead one is still reachable from any page, so it goes or gets its caller.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const HANDLER = /generate_handler!\s*\[([^\]]*)\]/g;
const NOT_A_CALLER = /\.test\.|\/test\/|\/__tests__\/|mock/i;

/** The command names in every `generate_handler![…]` of a Rust source, without their module paths. */
export function registeredCommands(rust: string): string[] {
  return [...rust.matchAll(HANDLER)].flatMap(([, list]) =>
    list
      .replace(/\/\/[^\n]*/g, "")
      .split(",")
      .map((entry) => entry.trim().split("::").pop() ?? "")
      .filter((name) => /^[a-z_][a-z0-9_]*$/.test(name)),
  );
}

/** The registered names that no source names in a string literal: `"name"`, or a plugin's `"plugin:<plugin>|name"`. */
export function uncalled(registered: string[], sources: string[]): string[] {
  const text = sources.join("\n");
  return [...new Set(registered)].filter((name) => !callForms(name).some((form) => text.includes(form))).sort();
}

function callForms(name: string): string[] {
  return [`"${name}"`, `'${name}'`, `|${name}"`, `|${name}'`];
}

function filesUnder(dir: string, extensions: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules" || name === "target") return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return filesUnder(path, extensions);
    return extensions.test(name) ? [path] : [];
  });
}

/** The commands `appDir` registers in `src-tauri/src` that its page code under `src/` never names. */
export function unusedCommands(appDir: string): string[] {
  const rust = filesUnder(join(appDir, "src-tauri", "src"), /\.rs$/).map((file) => readFileSync(file, "utf8"));
  const pages = filesUnder(join(appDir, "src"), /\.(ts|tsx)$/)
    .filter((file) => !NOT_A_CALLER.test(file))
    .map((file) => readFileSync(file, "utf8"));
  return uncalled(rust.flatMap(registeredCommands), pages);
}

if (import.meta.main) {
  const appDir = process.argv[2];
  if (!appDir) {
    console.error("Usage: bun unused-commands.ts <app folder>");
    process.exit(2);
  }
  const unused = unusedCommands(appDir);
  const clean = unused.length === 0;
  console.log(clean ? "Every registered command has a caller." : unused.join("\n"));
  process.exit(clean ? 0 : 1);
}
