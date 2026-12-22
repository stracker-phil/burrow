import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import {
  Group,
  installPageKeys,
  Modal,
  registerPageCommands,
  registerPageScope,
  Row,
  SettingsWindow,
  settingsWindowCommands,
  type SettingsPage,
} from "../index";

function GeneralPage() {
  return (
    <Group>
      <Row label="Language" anchor="language">
        <input aria-label="Nickname" />
      </Row>
    </Group>
  );
}

const PAGES: SettingsPage[] = [{ id: "general", title: "General", component: GeneralPage, rows: [{ id: "language", title: "Language" }] }];

function Settings({ sheet = false }: { sheet?: boolean }) {
  useEffect(() => installPageKeys(), []);
  return (
    <>
      <SettingsWindow pages={PAGES} page="general" onPageChange={() => {}} />
      {sheet && (
        <Modal label="Rename" onClose={() => {}}>
          <button type="button">Done</button>
        </Modal>
      )}
    </>
  );
}

function setup(options: { scope?: string; sheet?: boolean } = {}) {
  const closed: string[] = [];
  registerPageCommands(settingsWindowCommands({ close: () => void closed.push("closed"), scope: options.scope }));
  render(<Settings sheet={options.sheet} />);
  return { closed };
}

const search = () => screen.getByRole("searchbox", { name: "Search Settings" });

describe("settingsWindowCommands", () => {
  it("focuses the search with ⌘F", async () => {
    setup();
    await userEvent.click(screen.getByRole("heading", { name: "General" }));
    await userEvent.keyboard("{Meta>}f{/Meta}");
    expect(search()).toHaveFocus();
  });

  it("closes the window with Escape", async () => {
    const { closed } = setup();
    await userEvent.click(screen.getByRole("heading", { name: "General" }));
    await userEvent.keyboard("{Escape}");
    expect(closed).toEqual(["closed"]);
  });

  it("leaves Escape to a focused text field", async () => {
    const { closed } = setup();
    await userEvent.click(screen.getByRole("textbox", { name: "Nickname" }));
    await userEvent.keyboard("{Escape}");
    expect(closed).toEqual([]);
  });

  it("leaves Escape to an open sheet", async () => {
    const { closed } = setup({ sheet: true });
    await userEvent.keyboard("{Escape}");
    expect(closed).toEqual([]);
  });

  it("works only while its scope is active", async () => {
    let inSettings = false;
    registerPageScope({ id: "settings", label: "Settings window", isActive: () => inSettings });
    const { closed } = setup({ scope: "settings" });
    await userEvent.click(screen.getByRole("heading", { name: "General" }));
    await userEvent.keyboard("{Escape}");
    inSettings = true;
    await userEvent.keyboard("{Escape}");
    expect(closed).toEqual(["closed"]);
  });

  it("names the commands in the app's language", () => {
    const titles = settingsWindowCommands({ close: () => {}, texts: { search: "Einstellungen durchsuchen", close: "Einstellungen schließen" } }).map(
      (command) => command.title,
    );
    expect(titles).toEqual(["Einstellungen durchsuchen", "Einstellungen schließen"]);
  });
});
