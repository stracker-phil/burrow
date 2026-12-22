import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  registerPageCommands,
  registerPageScope,
  resetOverlays,
  resetPageCommands,
  setBindingOverrides,
  setMenuKeys,
  ShortcutsDialog,
  type PageCommand,
  type ShortcutsDialogProps,
} from "../index";

beforeEach(() => {
  resetPageCommands();
});

afterEach(() => {
  resetOverlays();
  resetPageCommands();
});

const command = (id: string, title: string, extra: Partial<PageCommand> = {}): PageCommand => ({ id, title, run: () => {}, ...extra });

const headings = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);

const open = (props: Partial<ShortcutsDialogProps> = {}) => render(<ShortcutsDialog onClose={() => {}} {...props} />);

describe("ShortcutsDialog", () => {
  describe("the rows", () => {
    it("lists a command with its title and its key", () => {
      registerPageCommands([command("garden.water", "Water the beds", { defaultBinding: "Mod+Shift+W" })]);

      open();

      const row = screen.getByText("Water the beds").parentElement!;
      expect(within(row).getByLabelText("⇧⌘W")).toBeInTheDocument();
      expect(within(row).getByText("⇧")).toBeInTheDocument();
      expect(within(row).getByText("⌘")).toBeInTheDocument();
      expect(within(row).getByText("W")).toBeInTheDocument();
    });

    it("lists a command whose key is the native menu item's accelerator", () => {
      registerPageCommands([command("view.zoom", "Zoom in")]);
      setMenuKeys({ "page:view.zoom": "CmdOrCtrl+=" });

      open();

      const row = screen.getByText("Zoom in").parentElement!;
      expect(within(row).getByLabelText("⌘=")).toBeInTheDocument();
    });

    it("leaves out a command without a key", () => {
      registerPageCommands([command("garden.water", "Water the beds", { defaultBinding: "Mod+W" }), command("garden.prune", "Prune the roses")]);

      open();

      expect(screen.getByText("Water the beds")).toBeInTheDocument();
      expect(screen.queryByText("Prune the roses")).not.toBeInTheDocument();
    });

    it("leaves out a command whose key the user removed", () => {
      registerPageCommands([command("garden.water", "Water the beds", { defaultBinding: "Mod+W" }), command("garden.mow", "Mow the lawn", { defaultBinding: "Mod+M" })]);
      setBindingOverrides({ "garden.water": null });

      open();

      expect(screen.queryByText("Water the beds")).not.toBeInTheDocument();
      expect(screen.getByText("Mow the lawn")).toBeInTheDocument();
    });

    it("shows the key the user chose", () => {
      registerPageCommands([command("garden.water", "Water the beds", { defaultBinding: "Mod+W" })]);
      setBindingOverrides({ "garden.water": "Alt+J" });

      open();

      expect(screen.getByLabelText("⌥J")).toBeInTheDocument();
    });

    it("leaves out a fallback, though it has the key of its command", () => {
      registerPageCommands([
        command("garden.water", "Water the beds", { defaultBinding: "Mod+W" }),
        command("garden.water.any", "Water anywhere", { fallbackFor: "garden.water" }),
      ]);

      open();

      expect(screen.getByText("Water the beds")).toBeInTheDocument();
      expect(screen.queryByText("Water anywhere")).not.toBeInTheDocument();
    });

    it("shows no heading for a group whose commands have no key", () => {
      registerPageScope({ id: "shed", label: "Shed", isActive: () => true });
      registerPageCommands([command("shed.sweep", "Sweep the floor", { scope: "shed" }), command("garden.water", "Water the beds", { defaultBinding: "Mod+W" })]);

      open();

      expect(headings()).toEqual(["General"]);
    });
  });

  describe("the groups", () => {
    const register = () => {
      registerPageScope({ id: "house", label: "House", isActive: () => true });
      registerPageScope({ id: "kitchen", parent: "house", label: "Kitchen", isActive: () => true });
      registerPageCommands([
        command("app.help", "Show help", { defaultBinding: "Mod+J" }),
        command("house.lock", "Lock the doors", { scope: "house", defaultBinding: "Mod+L" }),
        command("kitchen.cook", "Start cooking", { scope: "kitchen", defaultBinding: "Mod+K" }),
      ]);
    };

    it("puts the innermost scope first and the unscoped commands last", () => {
      register();

      open();

      expect(headings()).toEqual(["Kitchen", "House", "General"]);
    });

    it("lists each command under its own group", () => {
      register();

      open();

      expect(within(screen.getByRole("region", { name: "Kitchen" })).getByText("Start cooking")).toBeInTheDocument();
      expect(within(screen.getByRole("region", { name: "House" })).getByText("Lock the doors")).toBeInTheDocument();
      expect(within(screen.getByRole("region", { name: "General" })).getByText("Show help")).toBeInTheDocument();
    });

    it("leaves out a scope that is not active", () => {
      registerPageScope({ id: "house", label: "House", isActive: () => true });
      registerPageScope({ id: "attic", label: "Attic", isActive: () => false });
      registerPageCommands([
        command("house.lock", "Lock the doors", { scope: "house", defaultBinding: "Mod+L" }),
        command("attic.dust", "Dust the boxes", { scope: "attic", defaultBinding: "Mod+D" }),
      ]);

      open();

      expect(headings()).toEqual(["House"]);
      expect(screen.queryByText("Dust the boxes")).not.toBeInTheDocument();
    });

    it("shows the scopes it is given, even an inactive one", () => {
      registerPageScope({ id: "house", label: "House", isActive: () => true });
      registerPageScope({ id: "attic", label: "Attic", isActive: () => false });
      registerPageCommands([
        command("house.lock", "Lock the doors", { scope: "house", defaultBinding: "Mod+L" }),
        command("attic.dust", "Dust the boxes", { scope: "attic", defaultBinding: "Mod+D" }),
      ]);

      open({ scopes: ["attic"] });

      expect(headings()).toEqual(["Attic"]);
    });

    it("names the unscoped group by texts.window", () => {
      register();

      open({ texts: { window: "Überall" } });

      expect(headings()).toEqual(["Kitchen", "House", "Überall"]);
    });

    it("names a group by scopeLabel instead of the registered label", () => {
      register();

      open({ scopeLabel: (scope) => `Bereich ${scope}` });

      expect(headings()).toEqual(["Bereich kitchen", "Bereich house", "General"]);
      expect(screen.getByRole("region", { name: "Bereich house" })).toBeInTheDocument();
    });
  });

  describe("the sheet", () => {
    it("is a dialog named by its title and closes with its button", async () => {
      const onClose = vi.fn();
      open({ onClose });

      expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Close" }));

      expect(onClose).toHaveBeenCalled();
    });

    it("puts the data attributes it is given on the sheet", () => {
      open({ attributes: { "data-sheet": "shortcuts" } });

      expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toHaveAttribute("data-sheet", "shortcuts");
    });

    it("closes on Escape", async () => {
      const onClose = vi.fn();
      open({ onClose });

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
    });

    it("shows the texts it is given", () => {
      open({ texts: { title: "Tastenkürzel", close: "Schließen" } });

      expect(screen.getByRole("dialog", { name: "Tastenkürzel" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Schließen" })).toBeInTheDocument();
    });
  });
});
