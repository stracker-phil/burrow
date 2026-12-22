import { beforeEach, describe, expect, it } from "vitest";
import { activePageScopes, getPageScope, pageCommandForKey, registerPageCommands, registerPageScope, resetPageCommands } from "../index";

beforeEach(() => {
  resetPageCommands();
});

const always = () => true;

describe("registerPageScope", () => {
  it("throws on a parent that is not registered", () => {
    expect(() => registerPageScope({ id: "drawer", parent: "cabinet", label: "Drawer", isActive: always })).toThrow();
    expect(getPageScope("drawer")).toBeUndefined();
  });

  it("throws on a scope that is its own parent", () => {
    registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    expect(() => registerPageScope({ id: "cabinet", parent: "cabinet", label: "Cabinet", isActive: always })).toThrow();
  });

  it("throws on a parent that lies in the scope", () => {
    registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    registerPageScope({ id: "drawer", parent: "cabinet", label: "Drawer", isActive: always });
    expect(() => registerPageScope({ id: "cabinet", parent: "drawer", label: "Cabinet", isActive: always })).toThrow();
  });

  it("replaces a scope registered again under the same id", () => {
    registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    registerPageScope({ id: "cabinet", label: "Wardrobe", isActive: always });
    expect(getPageScope("cabinet")?.label).toBe("Wardrobe");
    expect(activePageScopes()).toEqual(["cabinet"]);
  });
});

describe("getPageScope", () => {
  it("gives the registered label and nothing for an unknown id", () => {
    registerPageScope({ id: "cabinet", label: "Kitchen cabinet", isActive: always });
    expect(getPageScope("cabinet")?.label).toBe("Kitchen cabinet");
    expect(getPageScope("shelf")).toBeUndefined();
  });
});

describe("activePageScopes", () => {
  it("lists the active scopes in the order they were registered", () => {
    registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    registerPageScope({ id: "shelf", label: "Shelf", isActive: always });
    registerPageScope({ id: "drawer", parent: "cabinet", label: "Drawer", isActive: always });
    expect(activePageScopes()).toEqual(["cabinet", "shelf", "drawer"]);
  });

  it("leaves out a scope whose own isActive is false", () => {
    registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    registerPageScope({ id: "shelf", label: "Shelf", isActive: () => false });
    expect(activePageScopes()).toEqual(["cabinet"]);
  });

  it("leaves out a scope whose ancestor is inactive, however deep", () => {
    let cabinetOpen = true;
    registerPageScope({ id: "cabinet", label: "Cabinet", isActive: () => cabinetOpen });
    registerPageScope({ id: "drawer", parent: "cabinet", label: "Drawer", isActive: always });
    registerPageScope({ id: "tray", parent: "drawer", label: "Tray", isActive: always });
    expect(activePageScopes()).toEqual(["cabinet", "drawer", "tray"]);
    cabinetOpen = false;
    expect(activePageScopes()).toEqual([]);
  });

  it("keeps a parent active while its child is inactive", () => {
    registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    registerPageScope({ id: "drawer", parent: "cabinet", label: "Drawer", isActive: () => false });
    expect(activePageScopes()).toEqual(["cabinet"]);
  });
});

describe("the scope remover", () => {
  it("takes the scope out, so it is no longer listed or active", () => {
    const remove = registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    remove();
    expect(getPageScope("cabinet")).toBeUndefined();
    expect(activePageScopes()).toEqual([]);
  });

  it("leaves a scope that another registration replaced since", () => {
    const remove = registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    registerPageScope({ id: "cabinet", label: "Wardrobe", isActive: always });
    remove();
    expect(getPageScope("cabinet")?.label).toBe("Wardrobe");
  });

  it("leaves the commands of a removed scope without their key until it is back", () => {
    const remove = registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    const open = { id: "cabinet.open", title: "Open", scope: "cabinet", defaultBinding: "Mod+O", run: () => {} };
    registerPageCommands([open]);
    const key = { key: "o", metaKey: true, ctrlKey: false, altKey: false, shiftKey: false };
    remove();
    expect(pageCommandForKey(key)).toBeNull();
    registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    expect(pageCommandForKey(key)).toBe(open);
  });

  it("is harmless when called twice", () => {
    const remove = registerPageScope({ id: "cabinet", label: "Cabinet", isActive: always });
    remove();
    remove();
    expect(getPageScope("cabinet")).toBeUndefined();
  });
});
