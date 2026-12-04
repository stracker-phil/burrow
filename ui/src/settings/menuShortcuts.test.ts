import { describe, expect, it } from "vitest";
import { menuShortcutGroups, type MenuShortcut } from "../index";

const shortcut = (menu: string, command: string, extra: Partial<MenuShortcut> = {}): MenuShortcut => ({
  menu,
  label: `Label of ${command}`,
  command,
  defaultKey: null,
  key: null,
  ...extra,
});

describe("menuShortcutGroups", () => {
  it("gives no groups for no shortcuts", () => {
    expect(menuShortcutGroups([])).toEqual([]);
  });

  it("makes a row of a shortcut with its command, label and keys", () => {
    const groups = menuShortcutGroups([shortcut("Garden", "garden.water", { label: "Water the beds", defaultKey: "CmdOrCtrl+W", key: "CmdOrCtrl+Shift+W" })]);

    expect(groups).toEqual([
      {
        id: "Garden",
        title: "Garden",
        rows: [{ id: "garden.water", title: "Water the beds", binding: "CmdOrCtrl+Shift+W", defaultBinding: "CmdOrCtrl+W" }],
      },
    ]);
  });

  it("keeps a removed key as null next to its default", () => {
    const [group] = menuShortcutGroups([shortcut("Garden", "garden.water", { defaultKey: "CmdOrCtrl+W", key: null })]);

    expect(group.rows[0]).toMatchObject({ binding: null, defaultBinding: "CmdOrCtrl+W" });
  });

  describe("with oneGroup", () => {
    const oneGroup = { id: "menu-keys", title: "Menu keys" };

    it("gives no groups for no shortcuts", () => {
      expect(menuShortcutGroups([], { oneGroup })).toEqual([]);
    });

    it("puts every shortcut in one group with the given id and title, in input order", () => {
      const groups = menuShortcutGroups(
        [shortcut("Shed", "shed.open"), shortcut("Garden", "garden.water"), shortcut("Shed", "shed.lock")],
        { oneGroup },
      );

      expect(groups).toHaveLength(1);
      expect(groups[0]).toMatchObject(oneGroup);
      expect(groups[0].rows.map((row) => row.id)).toEqual(["shed.open", "garden.water", "shed.lock"]);
    });

    it("shows the menu as each row's description", () => {
      const [group] = menuShortcutGroups(
        [shortcut("Shed", "shed.open", { label: "Open the shed", defaultKey: "CmdOrCtrl+O", key: null }), shortcut("Garden", "garden.water")],
        { oneGroup },
      );

      expect(group.rows[0]).toEqual({ id: "shed.open", title: "Open the shed", binding: null, defaultBinding: "CmdOrCtrl+O", description: "Shed" });
      expect(group.rows[1].description).toBe("Garden");
    });
  });

  it("groups the shortcuts per menu in the order the menus first appear", () => {
    const groups = menuShortcutGroups([
      shortcut("Garden", "garden.water"),
      shortcut("Shed", "shed.open"),
      shortcut("Garden", "garden.prune"),
      shortcut("Shed", "shed.lock"),
      shortcut("Greenhouse", "greenhouse.vent"),
    ]);

    expect(groups.map((group) => group.title)).toEqual(["Garden", "Shed", "Greenhouse"]);
    expect(groups.map((group) => group.rows.map((row) => row.id))).toEqual([
      ["garden.water", "garden.prune"],
      ["shed.open", "shed.lock"],
      ["greenhouse.vent"],
    ]);
  });
});
