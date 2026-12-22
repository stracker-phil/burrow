import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindingOf,
  canRunPageCommand,
  itemCommands,
  registerPageCommands,
  registerPageScope,
  resetPageCommands,
  runPageCommand,
  setBindingOverrides,
  setMenuKeys,
  setPageCommandErrorHandler,
} from "../index";

interface Site {
  id: string;
  locked: boolean;
}

const northwind: Site = { id: "northwind", locked: false };
const harbor: Site = { id: "harbor", locked: true };

function setup(current: () => Site | null | undefined = () => northwind) {
  const ran: string[] = [];
  const commands = itemCommands<Site, "lock" | "open" | "rename">({
    lock: {
      title: "Lock",
      defaultBinding: "Mod+Shift+L",
      when: (site) => !site.locked,
      run: (site) => {
        ran.push(`lock:${site.id}`);
      },
    },
    open: {
      title: "Open",
      scope: "sites",
      run: (site) => {
        ran.push(`open:${site.id}`);
      },
    },
    rename: {
      title: "Rename",
      run: (site) => {
        ran.push(`rename:${site.id}`);
        if (site.locked) throw new Error("Harbor is locked");
      },
    },
  });
  return { commands, ran, current, page: () => commands.pageCommands(current) };
}

beforeEach(() => {
  resetPageCommands();
  registerPageScope({ id: "sites", label: "Sites", isActive: () => true });
});

describe("pageCommands", () => {
  it("gives one command per table entry with the table key as id and the title", () => {
    const { page } = setup();
    expect(page().map(({ id, title }) => ({ id, title }))).toEqual([
      { id: "lock", title: "Lock" },
      { id: "open", title: "Open" },
      { id: "rename", title: "Rename" },
    ]);
  });

  it("passes the scope and the default binding through", () => {
    const commands = setup().page();
    expect(commands.find((c) => c.id === "lock")?.defaultBinding).toBe("Mod+Shift+L");
    expect(commands.find((c) => c.id === "open")?.scope).toBe("sites");
  });

  describe("when", () => {
    it.each([
      ["null", null],
      ["undefined", undefined],
    ])("is false while there is no current item (%s)", (_name, none) => {
      const { page } = setup(() => none);
      registerPageCommands(page());
      expect(canRunPageCommand("open")).toBe(false);
      expect(canRunPageCommand("lock")).toBe(false);
    });

    it("follows the entry's own condition for the current item", () => {
      let item = northwind;
      registerPageCommands(setup(() => item).page());
      expect(canRunPageCommand("lock")).toBe(true);
      item = harbor;
      expect(canRunPageCommand("lock")).toBe(false);
    });

    it("is true for an entry without a condition once there is a current item", () => {
      registerPageCommands(setup(() => harbor).page());
      expect(canRunPageCommand("open")).toBe(true);
    });
  });

  describe("run", () => {
    it("runs the entry on the current item", () => {
      const { page, ran } = setup(() => northwind);
      registerPageCommands(page());
      expect(runPageCommand("open")).toBe(true);
      expect(ran).toEqual(["open:northwind"]);
    });

    it("runs on whichever item is current at that moment", () => {
      let item = northwind;
      const { page, ran } = setup(() => item);
      registerPageCommands(page());
      item = harbor;
      runPageCommand("open");
      expect(ran).toEqual(["open:harbor"]);
    });

    it("does not run without a current item", () => {
      const { page, ran } = setup(() => null);
      registerPageCommands(page());
      expect(runPageCommand("open")).toBe(false);
      expect(ran).toEqual([]);
    });
  });
});

describe("menuItem", () => {
  it("has the entry's title as its text", () => {
    expect(setup().commands.menuItem("open", northwind).text).toBe("Open");
  });

  it("is enabled for an entry without a condition", () => {
    expect(setup().commands.menuItem("open", harbor).disabled).toBe(false);
  });

  it("is disabled exactly where the condition refuses the clicked item", () => {
    const { commands } = setup();
    expect(commands.menuItem("lock", northwind).disabled).toBe(false);
    expect(commands.menuItem("lock", harbor).disabled).toBe(true);
  });

  it("judges the clicked item, not the current one", () => {
    const { commands, page } = setup(() => northwind);
    registerPageCommands(page());
    expect(canRunPageCommand("lock")).toBe(true);
    expect(commands.menuItem("lock", harbor).disabled).toBe(true);
  });

  it("runs the entry on the clicked item, not the current one", () => {
    const { commands, page, ran } = setup(() => northwind);
    registerPageCommands(page());
    commands.menuItem("open", harbor).run?.();
    expect(ran).toEqual(["open:harbor"]);
  });

  it("runs on the clicked item when there is no current item", () => {
    const { commands, page, ran } = setup(() => null);
    registerPageCommands(page());
    commands.menuItem("open", northwind).run?.();
    expect(ran).toEqual(["open:northwind"]);
  });

  describe("keys", () => {
    it("shows the command's binding in its stored form", () => {
      const { commands, page } = setup();
      registerPageCommands(page());
      const keys = commands.menuItem("lock", northwind).keys;
      expect(keys).toBeDefined();
      expect(keys).toBe(bindingOf("lock"));
    });

    it("follows the user's override", () => {
      const { commands, page } = setup();
      registerPageCommands(page());
      const before = commands.menuItem("lock", northwind).keys;
      setBindingOverrides({ lock: "Mod+Shift+U" });
      const after = commands.menuItem("lock", northwind).keys;
      expect(after).toBe(bindingOf("lock"));
      expect(after).not.toBe(before);
    });

    it("shows the menu accelerator of a command with no key of its own", () => {
      const { commands, page } = setup();
      registerPageCommands(page());
      setMenuKeys({ "page:open": "CmdOrCtrl+Alt+O" });
      const keys = commands.menuItem("open", northwind).keys;
      expect(keys).toBeDefined();
      expect(keys).not.toBe("");
    });

    it("is undefined when the command has no key", () => {
      const { commands, page } = setup();
      registerPageCommands(page());
      expect(commands.menuItem("rename", northwind).keys).toBeUndefined();
    });

    it("is undefined when the user removed the key", () => {
      const { commands, page } = setup();
      registerPageCommands(page());
      setBindingOverrides({ lock: null });
      expect(commands.menuItem("lock", northwind).keys).toBeUndefined();
    });

    it("is undefined while the command's scope is inactive", () => {
      let active = true;
      registerPageScope({ id: "sites", label: "Sites", isActive: () => active });
      const { commands, page } = setup();
      registerPageCommands(page());
      setMenuKeys({ "page:open": "CmdOrCtrl+Alt+O" });
      expect(commands.menuItem("open", northwind).keys).toBeDefined();
      active = false;
      expect(commands.menuItem("open", northwind).keys).toBeUndefined();
    });
  });

  describe("extra", () => {
    it("replaces the fields it names", () => {
      const item = setup().commands.menuItem("lock", northwind, { text: "Unlock", danger: true });
      expect(item.text).toBe("Unlock");
      expect(item.danger).toBe(true);
    });

    it("keeps the other fields", () => {
      const { commands, ran } = setup();
      const item = commands.menuItem("lock", northwind, { text: "Unlock" });
      expect(item.disabled).toBe(false);
      item.run?.();
      expect(ran).toEqual(["lock:northwind"]);
    });
  });

  describe("a failing run", () => {
    it("reports a throw to the page command error handler", () => {
      const handler = vi.fn();
      setPageCommandErrorHandler(handler);
      setup().commands.menuItem("rename", harbor).run?.();
      expect(handler.mock.calls[0]?.[0]).toEqual(new Error("Harbor is locked"));
    });

    it("reports a rejected promise to the page command error handler", async () => {
      const handler = vi.fn();
      setPageCommandErrorHandler(handler);
      const failure = new Error("Northwind is offline");
      const { commands } = (() => {
        const built = itemCommands<Site, "sync">({ sync: { title: "Sync", run: () => Promise.reject(failure) } });
        return { commands: built };
      })();
      commands.menuItem("sync", northwind).run?.();
      await vi.waitFor(() => expect(handler.mock.calls[0]?.[0]).toBe(failure));
    });
  });
});
