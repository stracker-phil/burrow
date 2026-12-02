import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  bindingOf,
  registerPageCommands,
  resetPageCommands,
  setBindingOverrides,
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

  it("is empty for an unknown id and fills in once the command is registered", () => {
    render(<KeyCap id="garden.water" />);
    expect(screen.getByRole("status", { name: "Key" })).toBeEmptyDOMElement();

    act(() => {
      registerPageCommands([command("garden.water", { defaultBinding: "Mod+W" })]);
    });
    expect(screen.getByRole("status", { name: "Key" })).toHaveTextContent("⌘W");
  });
});
