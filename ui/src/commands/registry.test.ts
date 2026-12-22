import { beforeEach, describe, expect, it } from "vitest";
import {
  bindingHolders,
  bindingOf,
  getPageCommand,
  listPageCommands,
  registerPageCommands,
  registerPageScope,
  resetPageCommands,
  setBindingOverrides,
  withBinding,
  type PageCommand,
} from "../index";

beforeEach(() => {
  resetPageCommands();
});

const command = (id: string, extra: Partial<PageCommand> = {}): PageCommand => ({
  id,
  title: `Title of ${id}`,
  run: () => {},
  ...extra,
});

const scope = (id: string, parent?: string) => registerPageScope({ id, parent, label: `Scope ${id}`, isActive: () => true });

const ids = (list: readonly PageCommand[]) => list.map((entry) => entry.id);

describe("registerPageCommands", () => {
  it("lists commands in the order they were registered and finds each by id", () => {
    const first = command("garden.water");
    const second = command("garden.prune");
    registerPageCommands([first, second]);
    expect(ids(listPageCommands())).toEqual(["garden.water", "garden.prune"]);
    expect(getPageCommand("garden.prune")).toBe(second);
    expect(getPageCommand("garden.mow")).toBeUndefined();
  });

  it("replaces a command registered again under the same id and keeps one entry", () => {
    registerPageCommands([command("garden.water", { title: "Water" })]);
    registerPageCommands([command("garden.water", { title: "Water the beds" })]);
    expect(ids(listPageCommands())).toEqual(["garden.water"]);
    expect(getPageCommand("garden.water")?.title).toBe("Water the beds");
  });

  it("throws on an unknown scope and registers nothing from that list", () => {
    expect(() => registerPageCommands([command("garden.water"), command("garden.prune", { scope: "shed" })])).toThrow();
    expect(listPageCommands()).toEqual([]);
    expect(getPageCommand("garden.water")).toBeUndefined();
  });

  it("accepts a command whose scope is registered", () => {
    scope("shed");
    registerPageCommands([command("garden.prune", { scope: "shed" })]);
    expect(ids(listPageCommands())).toEqual(["garden.prune"]);
  });

  describe("the unregister function", () => {
    it("removes the commands of its list and leaves others", () => {
      registerPageCommands([command("garden.mow")]);
      const unregister = registerPageCommands([command("garden.water"), command("garden.prune")]);
      unregister();
      expect(ids(listPageCommands())).toEqual(["garden.mow"]);
    });

    it("is harmless when called twice", () => {
      const unregister = registerPageCommands([command("garden.water")]);
      unregister();
      registerPageCommands([command("garden.water", { title: "Registered later" })]);
      unregister();
      expect(getPageCommand("garden.water")?.title).toBe("Registered later");
    });

    it("leaves a command that another registration replaced", () => {
      const unregisterA = registerPageCommands([command("x", { title: "From A" })]);
      registerPageCommands([command("x", { title: "From B" })]);
      unregisterA();
      expect(getPageCommand("x")?.title).toBe("From B");
    });

    it("gives the id back to the earlier registration when the newer one is taken out", () => {
      registerPageCommands([command("pane.close", { title: "First pane" })]);
      const unregisterSecond = registerPageCommands([command("pane.close", { title: "Second pane" })]);
      unregisterSecond();
      expect(getPageCommand("pane.close")?.title).toBe("First pane");
      expect(ids(listPageCommands())).toEqual(["pane.close"]);
    });

    it("answers with the newest of three and falls back in order as they are taken out", () => {
      registerPageCommands([command("pane.close", { title: "One" })]);
      const unregisterTwo = registerPageCommands([command("pane.close", { title: "Two" })]);
      const unregisterThree = registerPageCommands([command("pane.close", { title: "Three" })]);
      unregisterTwo();
      expect(getPageCommand("pane.close")?.title).toBe("Three");
      unregisterThree();
      expect(getPageCommand("pane.close")?.title).toBe("One");
    });

    it("keeps the id until every registration of it is taken out", () => {
      const unregisterA = registerPageCommands([command("pane.close")]);
      const unregisterB = registerPageCommands([command("pane.close")]);
      unregisterA();
      unregisterB();
      expect(getPageCommand("pane.close")).toBeUndefined();
      expect(listPageCommands()).toEqual([]);
    });
  });

  describe("listPageCommands", () => {
    it("keeps the same array between changes", () => {
      registerPageCommands([command("garden.water")]);
      expect(listPageCommands()).toBe(listPageCommands());
    });

    it("gives a new array after a register", () => {
      const before = listPageCommands();
      registerPageCommands([command("garden.water")]);
      expect(listPageCommands()).not.toBe(before);
    });

    it("gives a new array after an unregister", () => {
      const unregister = registerPageCommands([command("garden.water")]);
      const before = listPageCommands();
      unregister();
      expect(listPageCommands()).not.toBe(before);
    });

    it("gives a new array after setBindingOverrides", () => {
      registerPageCommands([command("garden.water")]);
      const before = listPageCommands();
      setBindingOverrides({ "garden.water": "Mod+W" });
      expect(listPageCommands()).not.toBe(before);
    });
  });
});

describe("resetPageCommands", () => {
  it("forgets commands", () => {
    registerPageCommands([command("garden.water")]);
    resetPageCommands();
    expect(listPageCommands()).toEqual([]);
    expect(getPageCommand("garden.water")).toBeUndefined();
  });

  it("forgets scopes, so a command naming the old scope throws", () => {
    scope("shed");
    resetPageCommands();
    expect(() => registerPageCommands([command("garden.prune", { scope: "shed" })])).toThrow();
  });

  it("forgets the binding overrides", () => {
    setBindingOverrides({ "garden.water": "Mod+J" });
    resetPageCommands();
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
    expect(bindingOf("garden.water")).toBe("Mod+W");
  });
});

describe("bindingOf", () => {
  it("gives the default binding in its normal form", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "shift+mod+k" })]);
    expect(bindingOf("garden.water")).toBe("Mod+Shift+K");
  });

  it("prefers the user's override over the default", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+K" })]);
    setBindingOverrides({ "garden.water": "alt+j" });
    expect(bindingOf("garden.water")).toBe("Alt+J");
  });

  it("gives null for an override of null, though a default exists", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+K" })]);
    setBindingOverrides({ "garden.water": null });
    expect(bindingOf("garden.water")).toBeNull();
  });

  it("gives null for an unreadable override", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+K" })]);
    setBindingOverrides({ "garden.water": "Mod+" });
    expect(bindingOf("garden.water")).toBeNull();
  });

  it("gives null for an unknown id and for a command without a default", () => {
    registerPageCommands([command("garden.water")]);
    expect(bindingOf("garden.mow")).toBeNull();
    expect(bindingOf("garden.water")).toBeNull();
  });

  it("reads the custom overrides instead of the set ones when given", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+K" })]);
    setBindingOverrides({ "garden.water": "Mod+J" });
    expect(bindingOf("garden.water", { "garden.water": "Mod+L" })).toBe("Mod+L");
    expect(bindingOf("garden.water", {})).toBe("Mod+K");
  });

  describe("of a fallback", () => {
    const pair = () =>
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" }), command("garden.water.all", { fallbackFor: "garden.water" })]);

    it("is the key of the command it stands in for", () => {
      pair();
      expect(bindingOf("garden.water.all")).toBe("Mod+W");
    });

    it("follows the owner's override", () => {
      pair();
      setBindingOverrides({ "garden.water": "alt+j" });
      expect(bindingOf("garden.water.all")).toBe("Alt+J");
    });

    it("is none when the owner's key is removed", () => {
      pair();
      setBindingOverrides({ "garden.water": null });
      expect(bindingOf("garden.water.all")).toBeNull();
    });

    it("follows the owner's key in custom overrides", () => {
      pair();
      expect(bindingOf("garden.water.all", { "garden.water": "Mod+L" })).toBe("Mod+L");
    });

    it("ignores an override on its own id", () => {
      pair();
      setBindingOverrides({ "garden.water.all": "Mod+Z" });
      expect(bindingOf("garden.water.all")).toBe("Mod+W");
    });
  });
});

describe("setBindingOverrides", () => {
  it("replaces the earlier overrides instead of merging", () => {
    registerPageCommands([
      command("garden.water", { defaultBinding: "Mod+W" }),
      command("garden.prune", { defaultBinding: "Mod+P" }),
    ]);
    setBindingOverrides({ "garden.water": "Mod+1" });
    setBindingOverrides({ "garden.prune": "Mod+2" });
    expect(bindingOf("garden.water")).toBe("Mod+W");
    expect(bindingOf("garden.prune")).toBe("Mod+2");
  });

  it("is not affected by changes to the passed object afterwards", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
    const given: Record<string, string | null> = { "garden.water": "Mod+1" };
    setBindingOverrides(given);
    given["garden.water"] = "Mod+2";
    given["garden.prune"] = "Mod+3";
    expect(bindingOf("garden.water")).toBe("Mod+1");
    expect(bindingOf("garden.prune")).toBeNull();
  });
});

describe("bindingHolders", () => {
  it("returns a command with the same binding in the same scope", () => {
    scope("shed");
    registerPageCommands([
      command("a", { scope: "shed", defaultBinding: "Mod+K" }),
      command("b", { scope: "shed", defaultBinding: "Mod+K" }),
      command("c", { scope: "shed", defaultBinding: "Mod+J" }),
    ]);
    expect(ids(bindingHolders("a", "mod+k"))).toEqual(["b"]);
  });

  it("does not return a command in a sibling scope", () => {
    scope("house");
    scope("shed", "house");
    scope("greenhouse", "house");
    registerPageCommands([
      command("a", { scope: "shed", defaultBinding: "Mod+K" }),
      command("b", { scope: "greenhouse", defaultBinding: "Mod+K" }),
    ]);
    expect(bindingHolders("a", "Mod+K")).toEqual([]);
  });

  it("returns a command in a parent scope and one in a child scope", () => {
    scope("house");
    scope("shed", "house");
    scope("workbench", "shed");
    registerPageCommands([
      command("middle", { scope: "shed", defaultBinding: "Mod+K" }),
      command("outer", { scope: "house", defaultBinding: "Mod+K" }),
      command("inner", { scope: "workbench", defaultBinding: "Mod+K" }),
    ]);
    expect(ids(bindingHolders("middle", "Mod+K")).sort()).toEqual(["inner", "outer"]);
  });

  it("treats a command without a scope as overlapping every scope", () => {
    scope("shed");
    registerPageCommands([
      command("a", { scope: "shed", defaultBinding: "Mod+K" }),
      command("everywhere", { defaultBinding: "Mod+K" }),
    ]);
    expect(ids(bindingHolders("a", "Mod+K"))).toEqual(["everywhere"]);
    expect(ids(bindingHolders("everywhere", "Mod+K"))).toEqual(["a"]);
  });

  it("excludes the command itself", () => {
    registerPageCommands([command("a", { defaultBinding: "Mod+K" })]);
    expect(bindingHolders("a", "Mod+K")).toEqual([]);
  });

  it("asks the custom overrides instead of the set ones when given", () => {
    registerPageCommands([command("a"), command("b", { defaultBinding: "Mod+K" })]);
    expect(ids(bindingHolders("a", "Mod+K"))).toEqual(["b"]);
    expect(bindingHolders("a", "Mod+K", { b: "Mod+J" })).toEqual([]);
    expect(bindingHolders("a", "Mod+K", { b: null })).toEqual([]);
    expect(ids(bindingHolders("a", "Mod+Q", { b: "Mod+Q" }))).toEqual(["b"]);
  });

  it("never lists a fallback", () => {
    registerPageCommands([
      command("a", { defaultBinding: "Mod+K" }),
      command("b", { defaultBinding: "Mod+K" }),
      command("b.all", { fallbackFor: "b" }),
    ]);
    expect(ids(bindingHolders("a", "Mod+K"))).toEqual(["b"]);
  });

  it("returns nothing when asked for a fallback", () => {
    registerPageCommands([
      command("a", { defaultBinding: "Mod+K" }),
      command("b", { defaultBinding: "Mod+J" }),
      command("b.all", { fallbackFor: "b" }),
    ]);
    expect(bindingHolders("b.all", "Mod+K")).toEqual([]);
  });

  it("returns nothing for an unknown id or an unreadable binding", () => {
    registerPageCommands([command("a", { defaultBinding: "Mod+K" }), command("b", { defaultBinding: "Mod+K" })]);
    expect(bindingHolders("missing", "Mod+K")).toEqual([]);
    expect(bindingHolders("a", "Mod+")).toEqual([]);
  });

  describe("with exclusiveWith", () => {
    it("still reports the clash when no command lists the other", () => {
      registerPageCommands([
        command("preview.close", { defaultBinding: "Escape" }),
        command("view.back", { defaultBinding: "Escape" }),
      ]);
      expect(ids(bindingHolders("preview.close", "Escape"))).toEqual(["view.back"]);
    });

    it("does not list a command the asked command names", () => {
      registerPageCommands([
        command("preview.close", { defaultBinding: "Escape", exclusiveWith: ["view.back"] }),
        command("view.back", { defaultBinding: "Escape" }),
      ]);
      expect(bindingHolders("preview.close", "Escape")).toEqual([]);
    });

    it("does not list a command that names the asked command", () => {
      registerPageCommands([
        command("preview.close", { defaultBinding: "Escape", exclusiveWith: ["view.back"] }),
        command("view.back", { defaultBinding: "Escape" }),
      ]);
      expect(bindingHolders("view.back", "Escape")).toEqual([]);
    });

    it("keeps listing other commands that share the key", () => {
      registerPageCommands([
        command("preview.close", { defaultBinding: "Escape", exclusiveWith: ["view.back"] }),
        command("view.back", { defaultBinding: "Escape" }),
        command("dialog.dismiss", { defaultBinding: "Escape" }),
      ]);
      expect(ids(bindingHolders("preview.close", "Escape"))).toEqual(["dialog.dismiss"]);
    });

    it("does not hide the pair when it names a third command", () => {
      registerPageCommands([
        command("preview.close", { defaultBinding: "Escape", exclusiveWith: ["dialog.dismiss"] }),
        command("view.back", { defaultBinding: "Escape" }),
        command("dialog.dismiss", { defaultBinding: "Mod+D" }),
      ]);
      expect(ids(bindingHolders("preview.close", "Escape"))).toEqual(["view.back"]);
      expect(ids(bindingHolders("view.back", "Escape"))).toEqual(["preview.close"]);
    });

    it("applies to a key the other command has by default", () => {
      registerPageCommands([
        command("preview.close", { exclusiveWith: ["view.back"] }),
        command("view.back", { defaultBinding: "Mod+J" }),
      ]);
      expect(bindingHolders("preview.close", "Mod+J")).toEqual([]);
    });
  });
});

describe("withBinding", () => {
  it("puts the command on the binding in the stored spelling", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
    expect(withBinding({}, "garden.water", "shift+mod+k")).toEqual({ "garden.water": "Mod+Shift+K" });
  });

  it("keeps the overrides of other commands", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" }), command("garden.prune", { defaultBinding: "Mod+P" })]);
    expect(withBinding({ "garden.prune": "Mod+L" }, "garden.water", "Mod+K")).toEqual({ "garden.prune": "Mod+L", "garden.water": "Mod+K" });
  });

  it("replaces an existing override of the command", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
    expect(withBinding({ "garden.water": "Mod+J" }, "garden.water", "Mod+K")).toEqual({ "garden.water": "Mod+K" });
  });

  it("does not change the overrides it was given", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
    const custom = { "garden.water": "Mod+J" };
    withBinding(custom, "garden.water", "Mod+K");
    expect(custom).toEqual({ "garden.water": "Mod+J" });
  });

  describe("with the command's default", () => {
    it.each(["Mod+W", "mod+w", "W+Mod"])("drops the override for %s", (spelling) => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
      expect(withBinding({}, "garden.water", spelling)).toEqual({});
    });

    it("drops an existing override", () => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" }), command("garden.prune", { defaultBinding: "Mod+P" })]);
      expect(withBinding({ "garden.water": "Mod+J", "garden.prune": null }, "garden.water", "Mod+W")).toEqual({ "garden.prune": null });
    });
  });

  describe("with null", () => {
    it("gives a command with a default no key", () => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
      expect(withBinding({}, "garden.water", null)).toEqual({ "garden.water": null });
    });

    it("drops the override of a command without a default", () => {
      registerPageCommands([command("garden.water")]);
      expect(withBinding({ "garden.water": "Mod+J" }, "garden.water", null)).toEqual({});
    });
  });

  describe("with holders to take the key from", () => {
    it("leaves a holder with a default without a key in the same result", () => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" }), command("garden.prune", { defaultBinding: "Mod+P" })]);
      expect(withBinding({}, "garden.water", "Mod+P", ["garden.prune"])).toEqual({ "garden.water": "Mod+P", "garden.prune": null });
    });

    it("drops the override of a holder without a default", () => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" }), command("garden.prune")]);
      expect(withBinding({ "garden.prune": "Mod+K" }, "garden.water", "Mod+K", ["garden.prune"])).toEqual({ "garden.water": "Mod+K" });
    });

    it("leaves every holder without a key", () => {
      registerPageCommands([
        command("garden.water", { defaultBinding: "Mod+W" }),
        command("garden.prune", { defaultBinding: "Mod+P" }),
        command("garden.sow", { defaultBinding: "Mod+S" }),
      ]);
      expect(withBinding({}, "garden.water", "Mod+K", ["garden.prune", "garden.sow"])).toEqual({
        "garden.water": "Mod+K",
        "garden.prune": null,
        "garden.sow": null,
      });
    });

    it("shows the new key on the command and none on the holder", () => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" }), command("garden.prune", { defaultBinding: "Mod+P" })]);
      const next = withBinding({}, "garden.water", "Mod+P", ["garden.prune"]);
      expect(bindingOf("garden.water", next)).toBe("Mod+P");
      expect(bindingOf("garden.prune", next)).toBeNull();
    });
  });

  describe("of a fallback", () => {
    it("writes the override of the command it stands in for", () => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" }), command("garden.water.all", { fallbackFor: "garden.water" })]);
      expect(withBinding({}, "garden.water.all", "Mod+K")).toEqual({ "garden.water": "Mod+K" });
    });

    it("drops the override of the command it stands in for on that command's default", () => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" }), command("garden.water.all", { fallbackFor: "garden.water" })]);
      expect(withBinding({ "garden.water": "Mod+K" }, "garden.water.all", "Mod+W")).toEqual({});
    });
  });

  describe("with an unreadable binding", () => {
    it("counts as no key for a command with a default", () => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
      expect(withBinding({}, "garden.water", "Mod+")).toEqual({ "garden.water": null });
    });

    it("counts as no key for a command without a default", () => {
      registerPageCommands([command("garden.water")]);
      expect(withBinding({ "garden.water": "Mod+J" }, "garden.water", "Mod+")).toEqual({});
    });
  });
});
