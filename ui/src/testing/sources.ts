import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** A file of the app read from disk: its path and its text. */
export interface SourceFile {
  path: string;
  text: string;
}

export interface ReadSourcesOptions {
  /** File endings to read; `.css`, `.ts` and `.tsx` by default. */
  extensions?: string[];
  /** Leaves a file out when it returns true (tests, generated types, the palettes). */
  skip?: (path: string) => boolean;
}

/** Every file under `dir` with one of the endings, read from disk: Vitest blanks CSS modules, `?raw` ones too,
 *  unless CSS processing is on, so a stylesheet check reads the files itself. Paths are `dir` joined with the
 *  file's relative path. */
export function readSources(dir: string, { extensions = [".css", ".ts", ".tsx"], skip }: ReadSourcesOptions = {}): SourceFile[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((relative) => join(dir, relative))
    .filter((path) => extensions.some((ending) => path.endsWith(ending)) && !skip?.(path))
    .sort()
    .map((path) => ({ path, text: readFileSync(path, "utf8") }));
}
