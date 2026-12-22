import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  bindingOf,
  registerPageCommands,
  resetPageCommands,
  setBindingOverrides,
  setMenuKeys,
  useBinding,
  useBindingLabel,
  usePageCommands,
  withKey,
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

function CommandList() {
  const commands = usePageCommands();
  return (
    <ul aria-label="Commands">
      {commands.map((entry) => (
        <li key={entry.id}>
          {entry.title}: {bindingOf(entry.id) ?? "no key"}
        </li>
      ))}
    </ul>
  );
}

function KeyCap({ id }: { id: string }) {
  return <output aria-label="Key">{useBindingLabel(id)}</output>;
}

describe("usePageCommands", () => {
  it("shows the commands registered before it rendered", () => {
    registerPageCommands([command("garden.water")]);
    render(<CommandList />);
    expect(screen.getByText("Title of garden.water: no key")).toBeInTheDocument();
  });

  it("renders again when commands are registered and unregistered", () => {
    render(<CommandList />);
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);

    let unregister = () => {};
    act(() => {
      unregister = registerPageCommands([command("garden.water"), command("garden.prune")]);
    });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);

    act(() => unregister());
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("renders again when the user's keys change", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
    render(<CommandList />);
    expect(screen.getByText("Title of garden.water: Mod+W")).toBeInTheDocument();

    act(() => setBindingOverrides({ "garden.water": "Mod+J" }));
    expect(screen.getByText("Title of garden.water: Mod+J")).toBeInTheDocument();
  });
});

describe("withKey", () => {
  it("ends the text with the command's key as macOS writes it", () => {
    registerPageCommands([command("sidebar.toggle", { defaultBinding: "Mod+Ctrl+S" })]);
    expect(withKey("Toggle sidebar", "sidebar.toggle")).toBe("Toggle sidebar (⌃⌘S)");
  });

  it("follows the user's keys", () => {
    registerPageCommands([command("sidebar.toggle", { defaultBinding: "Mod+Ctrl+S" })]);
    setBindingOverrides({ "sidebar.toggle": "Mod+Shift+B" });
    expect(withKey("Toggle sidebar", "sidebar.toggle")).toBe("Toggle sidebar (⇧⌘B)");
  });

  it("gives the text alone for a command without a key or an unknown id", () => {
    registerPageCommands([command("sidebar.toggle")]);
    expect(withKey("Toggle sidebar", "sidebar.toggle")).toBe("Toggle sidebar");
    expect(withKey("Toggle sidebar", "missing")).toBe("Toggle sidebar");
  });

  describe("with the native menu's keys", () => {
    it("shows the menu key for a command that is no page command", () => {
      setMenuKeys({ "app.find": "CmdOrCtrl+F" });
      expect(withKey("Find", "app.find")).toBe("Find (⌘F)");
    });

    it("takes the menu shortcuts as the list Rust sends", () => {
      setMenuKeys([
        { menu: "Edit", label: "Find", command: "app.find", defaultKey: "CmdOrCtrl+F", key: "CmdOrCtrl+Shift+F" },
        { menu: "View", label: "Inspector", command: "page:inspector", defaultKey: null, key: null },
      ]);
      registerPageCommands([command("inspector")]);
      expect(withKey("Find", "app.find")).toBe("Find (⇧⌘F)");
      expect(withKey("Inspector", "inspector")).toBe("Inspector");
    });

    it("replaces the keys of an earlier list", () => {
      setMenuKeys([{ menu: "Edit", label: "Find", command: "app.find", defaultKey: "CmdOrCtrl+F", key: "CmdOrCtrl+F" }]);
      setMenuKeys([{ menu: "File", label: "Print", command: "app.print", defaultKey: "CmdOrCtrl+P", key: "CmdOrCtrl+P" }]);
      expect(withKey("Find", "app.find")).toBe("Find");
      expect(withKey("Print", "app.print")).toBe("Print (⌘P)");
    });

    it("gives the text alone for a menu command without a key", () => {
      setMenuKeys({ "app.find": null });
      expect(withKey("Find", "app.find")).toBe("Find");
    });

    it("keeps a page command's own key over a menu key of the same id", () => {
      registerPageCommands([command("app.find", { defaultBinding: "Mod+Shift+F" })]);
      setMenuKeys({ "app.find": "CmdOrCtrl+F" });
      expect(withKey("Find", "app.find")).toBe("Find (⇧⌘F)");
    });

    it("keeps a page command without a key keyless over a menu key of the same id", () => {
      registerPageCommands([command("app.find")]);
      setMenuKeys({ "app.find": "CmdOrCtrl+F" });
      expect(withKey("Find", "app.find")).toBe("Find");
    });

    it("shows the menu item's key for a page command without a key of its own", () => {
      registerPageCommands([command("inspector")]);
      setMenuKeys({ "page:inspector": "CmdOrCtrl+Shift+I" });
      expect(withKey("Inspector", "inspector")).toBe("Inspector (⇧⌘I)");
    });

    it("keeps a page command's own key over its menu item's key", () => {
      registerPageCommands([command("inspector", { defaultBinding: "Mod+Alt+I" })]);
      setMenuKeys({ "page:inspector": "CmdOrCtrl+Shift+I" });
      expect(withKey("Inspector", "inspector")).toBe("Inspector (⌥⌘I)");
    });

    it("shows a menu key under the id as before for an id that is no page command", () => {
      registerPageCommands([command("inspector")]);
      setMenuKeys({ "app.find": "CmdOrCtrl+F" });
      expect(withKey("Find", "app.find")).toBe("Find (⌘F)");
    });

    it("replaces the earlier menu keys", () => {
      setMenuKeys({ "app.find": "CmdOrCtrl+F" });
      setMenuKeys({ "app.print": "CmdOrCtrl+P" });
      expect(withKey("Find", "app.find")).toBe("Find");
      expect(withKey("Print", "app.print")).toBe("Print (⌘P)");
    });

    it("forgets the menu keys when the commands are reset", () => {
      setMenuKeys({ "app.find": "CmdOrCtrl+F" });
      resetPageCommands();
      expect(withKey("Find", "app.find")).toBe("Find");
    });
  });
});

function StoredBinding({ id }: { id: string }) {
  return <output aria-label="Binding">{useBinding(id) ?? "none"}</output>;
}

describe("useBinding", () => {
  it("gives the default binding in its stored form", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+Shift+K" })]);
    render(<StoredBinding id="garden.water" />);
    expect(screen.getByRole("status", { name: "Binding" })).toHaveTextContent("Mod+Shift+K");
  });

  it("updates after the user's keys change", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+Shift+K" })]);
    render(<StoredBinding id="garden.water" />);

    act(() => setBindingOverrides({ "garden.water": "Alt+Enter" }));
    expect(screen.getByRole("status", { name: "Binding" })).toHaveTextContent("Alt+Enter");

    act(() => setBindingOverrides({ "garden.water": null }));
    expect(screen.getByRole("status", { name: "Binding" })).toHaveTextContent("none");
  });

  it("gives null for a command without a key", () => {
    registerPageCommands([command("garden.water")]);
    render(<StoredBinding id="garden.water" />);
    expect(screen.getByRole("status", { name: "Binding" })).toHaveTextContent("none");
  });

  it("gives a menu key for a command without a page binding and follows its changes", () => {
    render(<StoredBinding id="app.find" />);
    expect(screen.getByRole("status", { name: "Binding" })).toHaveTextContent("none");

    act(() => setMenuKeys({ "app.find": "CmdOrCtrl+F" }));
    expect(screen.getByRole("status", { name: "Binding" })).toHaveTextContent("Mod+F");

    act(() => setMenuKeys({}));
    expect(screen.getByRole("status", { name: "Binding" })).toHaveTextContent("none");
  });
});

describe("useBindingLabel", () => {
  it("shows the default binding as macOS writes it", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+Shift+K" })]);
    render(<KeyCap id="garden.water" />);
    expect(screen.getByRole("status", { name: "Key" })).toHaveTextContent("⇧⌘K");
  });

  it("updates after the user's keys change", () => {
    registerPageCommands([command("garden.water", { defaultBinding: "Mod+Shift+K" })]);
    render(<KeyCap id="garden.water" />);

    act(() => setBindingOverrides({ "garden.water": "Alt+Enter" }));
    expect(screen.getByRole("status", { name: "Key" })).toHaveTextContent("⌥↩");

    act(() => setBindingOverrides({ "garden.water": null }));
    expect(screen.getByRole("status", { name: "Key" })).toBeEmptyDOMElement();
  });

  it("is empty for a command without a key", () => {
    registerPageCommands([command("garden.water")]);
    render(<KeyCap id="garden.water" />);
    expect(screen.getByRole("status", { name: "Key" })).toBeEmptyDOMElement();
  });

  it("shows a menu key and updates when the menu keys change", () => {
    render(<KeyCap id="app.find" />);
    expect(screen.getByRole("status", { name: "Key" })).toBeEmptyDOMElement();

    act(() => setMenuKeys({ "app.find": "CmdOrCtrl+F" }));
    expect(screen.getByRole("status", { name: "Key" })).toHaveTextContent("⌘F");

    act(() => setMenuKeys({ "app.find": "CmdOrCtrl+Shift+F" }));
    expect(screen.getByRole("status", { name: "Key" })).toHaveTextContent("⇧⌘F");

    act(() => setMenuKeys({}));
    expect(screen.getByRole("status", { name: "Key" })).toBeEmptyDOMElement();
  });

  it("shows the menu item's key of a page command without a key and follows its changes", () => {
    registerPageCommands([command("inspector")]);
    render(<KeyCap id="inspector" />);
    expect(screen.getByRole("status", { name: "Key" })).toBeEmptyDOMElement();

    act(() => setMenuKeys({ "page:inspector": "CmdOrCtrl+Shift+I" }));
    expect(screen.getByRole("status", { name: "Key" })).toHaveTextContent("⇧⌘I");
  });

  it("is empty for an unknown id and fills in once the command is registered", () => {
    render(<KeyCap id="garden.water" />);
    expect(screen.getByRole("status", { name: "Key" })).toBeEmptyDOMElement();

    act(() => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
    });
    expect(screen.getByRole("status", { name: "Key" })).toHaveTextContent("⌘W");
  });
});
