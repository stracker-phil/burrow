import type { SourceFile } from "./sources";

const IMPORT_SPECIFIER = /(?:\bfrom\s+|\bimport\s*\(\s*|^\s*import\s+)["']([^"']+)["']/gm;

/** The module specifiers a source imports, statically or dynamically. */
export function importSpecifiers(source: string): string[] {
  return [...source.matchAll(IMPORT_SPECIFIER)].map((match) => match[1]);
}

const isTauri = (specifier: string) => specifier.startsWith("@tauri-apps/api") || specifier.startsWith("@tauri-apps/plugin-");

/** The files that import Tauri although `allowed` says they may not: the family keeps Tauri behind the app's
 *  `api` module (catalog `module-boundaries`), so the page can be tested and read without it. */
export function tauriImportOffenders(files: readonly SourceFile[], allowed: (path: string) => boolean): string[] {
  return files.filter(({ path, text }) => !allowed(path) && importSpecifiers(text).some(isTauri)).map(({ path }) => path);
}
