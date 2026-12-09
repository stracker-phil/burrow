// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  registeredCommands,
  uncalled,
  unusedCommands,
} from "../plugin/skills/app-blueprint/scripts/unused-commands";

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function tempFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "burrow-unused-commands-"));
  folders.push(folder);
  return folder;
}

function put(root: string, path: string, content: string): void {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

describe("registeredCommands", () => {
  it("lists the names in a generate_handler block", () => {
    const rust = "tauri::generate_handler![list_notes, add_note]";

    expect(registeredCommands(rust)).toEqual(["list_notes", "add_note"]);
  });

  it("drops module paths from the names", () => {
    const rust = "tauri::generate_handler![list_notes, notes::add_note, crate::tags::rename_tag]";

    expect(registeredCommands(rust)).toEqual(["list_notes", "add_note", "rename_tag"]);
  });

  it("accepts a trailing comma and a list over several lines", () => {
    const rust = `tauri::generate_handler![
      list_notes,
      add_note,
    ]`;

    expect(registeredCommands(rust)).toEqual(["list_notes", "add_note"]);
  });

  it("ignores line comments inside the list", () => {
    const rust = `tauri::generate_handler![
      list_notes, // the main list
      // remove_note,
      add_note,
    ]`;

    expect(registeredCommands(rust)).toEqual(["list_notes", "add_note"]);
  });

  it("collects the names of several generate_handler blocks in one source", () => {
    const rust = `
      fn main_handler() { tauri::generate_handler![list_notes, add_note] }
      fn tray_handler() { tauri::generate_handler![pin::pin_note] }
    `;

    expect(registeredCommands(rust)).toEqual(["list_notes", "add_note", "pin_note"]);
  });

  it("returns nothing for a source without a handler", () => {
    expect(registeredCommands("fn main() {}")).toEqual([]);
  });
});

describe("uncalled", () => {
  it("does not report a name in double quotes", () => {
    expect(uncalled(["list_notes"], [`invoke("list_notes")`])).toEqual([]);
  });

  it("does not report a name in single quotes", () => {
    expect(uncalled(["list_notes"], [`invoke('list_notes')`])).toEqual([]);
  });

  it("does not report a plugin command invoked as plugin:stage|name", () => {
    expect(uncalled(["pin_note"], [`invoke("plugin:shelf|pin_note")`])).toEqual([]);
  });

  it("reports a name that only appears inside a longer string", () => {
    expect(uncalled(["get_list"], [`invoke("get_lists")`])).toEqual(["get_list"]);
  });

  it("reports a name that only appears inside a longer identifier", () => {
    expect(uncalled(["add_note"], [`const readd_note = add_note_later;`, `invoke("re_add_note")`])).toEqual([
      "add_note",
    ]);
  });

  it("reports a name that is not in any source", () => {
    expect(uncalled(["list_notes", "add_note"], [`invoke("list_notes")`])).toEqual(["add_note"]);
  });

  it("finds a name in any of the sources", () => {
    expect(uncalled(["list_notes", "add_note"], [`invoke("list_notes")`, `invoke("add_note")`])).toEqual([]);
  });

  it("lists a duplicated name once", () => {
    expect(uncalled(["add_note", "add_note", "list_notes"], [`invoke("list_notes")`])).toEqual(["add_note"]);
  });

  it("returns the names sorted", () => {
    expect(uncalled(["zip_notes", "add_note", "merge_notes"], [])).toEqual(["add_note", "merge_notes", "zip_notes"]);
  });
});

describe("unusedCommands", () => {
  function app(): string {
    const root = tempFolder();
    put(
      root,
      "src-tauri/src/main.rs",
      "tauri::generate_handler![list_notes, add_note, notes::pin_note, tags::rename_tag]",
    );
    return root;
  }

  it("does not report a command that page code names", () => {
    const root = app();
    put(root, "src/pages/Notes.tsx", `invoke("list_notes"); invoke("add_note"); invoke("pin_note"); invoke("rename_tag");`);

    expect(unusedCommands(root)).toEqual([]);
  });

  it("reads Rust sources from nested folders", () => {
    const root = tempFolder();
    put(root, "src-tauri/src/commands/tags.rs", "tauri::generate_handler![tags::rename_tag]");
    put(root, "src/App.ts", "export {};");

    expect(unusedCommands(root)).toEqual(["rename_tag"]);
  });

  it("reports a command that only a .test.ts file names", () => {
    const root = app();
    put(root, "src/pages/Notes.tsx", `invoke("list_notes"); invoke("add_note"); invoke("rename_tag");`);
    put(root, "src/pages/Notes.test.ts", `expect(invoke).toHaveBeenCalledWith("pin_note");`);

    expect(unusedCommands(root)).toEqual(["pin_note"]);
  });

  it("reports a command that only a file under a test folder names", () => {
    const root = app();
    put(root, "src/pages/Notes.tsx", `invoke("list_notes"); invoke("add_note"); invoke("pin_note");`);
    put(root, "src/test/helpers.ts", `export const call = () => invoke("rename_tag");`);

    expect(unusedCommands(root)).toEqual(["rename_tag"]);
  });

  it("reports a command that only a file with mock in its path names", () => {
    const root = app();
    put(root, "src/pages/Notes.tsx", `invoke("list_notes"); invoke("add_note"); invoke("rename_tag");`);
    put(root, "src/lib/mockBackend.ts", `export const fake = { pin_note: 1 }; invoke("pin_note");`);

    expect(unusedCommands(root)).toEqual(["pin_note"]);
  });

  it("skips node_modules under src", () => {
    const root = app();
    put(root, "src/pages/Notes.tsx", `invoke("list_notes"); invoke("add_note"); invoke("pin_note");`);
    put(root, "src/node_modules/shelf/index.ts", `invoke("rename_tag");`);

    expect(unusedCommands(root)).toEqual(["rename_tag"]);
  });

  it("returns the unused commands sorted", () => {
    const root = app();
    put(root, "src/App.ts", "export {};");

    expect(unusedCommands(root)).toEqual(["add_note", "list_notes", "pin_note", "rename_tag"]);
  });
});
