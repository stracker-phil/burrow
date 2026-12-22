import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  AboutPage,
  commandShortcutGroups,
  DataFolderRow,
  DiagnosticsGroups,
  LaunchAtLoginRow,
  LogFolderRow,
  registerPageScope,
  setUsageRecorder,
  settingsIndexProblems,
  settingsIndexRows,
  statusDiagnostics,
  useSettingsRoute,
  type PageCommand,
  type SettingsPage,
  type UsageEvent,
} from "../index";

const run = () => {};

describe("commandShortcutGroups", () => {
  const commands: PageCommand[] = [
    { id: "recipes.find", title: "Find Recipe", scope: "list", defaultBinding: "Mod+F", run },
    { id: "app.zoom", title: "Zoom In", defaultBinding: "Mod+=", run },
    { id: "recipes.delete", title: "Delete Recipe", scope: "list", defaultBinding: "Mod+Backspace", run },
    { id: "recipes.nothing", title: "Nothing to delete", scope: "list", fallbackFor: "recipes.delete", run },
    { id: "editor.bold", title: "Bold", scope: "editor", defaultBinding: "Mod+B", run },
  ];

  it("groups the commands by scope, window-wide first, with each key under the overrides and its default", () => {
    const groups = commandShortcutGroups(commands, { "recipes.find": "Mod+Shift+F", "editor.bold": null }, { title: (scope) => scope ?? "Everywhere" });

    expect(groups).toEqual([
      { id: "commands:", title: "Everywhere", rows: [{ id: "app.zoom", title: "Zoom In", binding: "Mod+=", defaultBinding: "Mod+=" }] },
      {
        id: "commands:list",
        title: "list",
        rows: [
          { id: "recipes.find", title: "Find Recipe", binding: "Mod+Shift+F", defaultBinding: "Mod+F" },
          { id: "recipes.delete", title: "Delete Recipe", binding: "Mod+Backspace", defaultBinding: "Mod+Backspace" },
        ],
      },
      { id: "commands:editor", title: "editor", rows: [{ id: "editor.bold", title: "Bold", binding: null, defaultBinding: "Mod+B" }] },
    ]);
  });

  it("orders the scopes as asked and titles them by their label", () => {
    registerPageScope({ id: "list", label: "In the recipe list", isActive: () => true });
    registerPageScope({ id: "editor", label: "In the editor", isActive: () => true });

    const groups = commandShortcutGroups(commands, {}, { order: ["editor", undefined] });

    expect(groups.map((group) => group.title)).toEqual(["In the editor", "In every window", "In the recipe list"]);
  });

  it("names the window-wide group in the app's words", () => {
    expect(commandShortcutGroups([commands[1]], {}, { windowTitle: "Überall" })[0].title).toBe("Überall");
  });
});

describe("settingsIndexRows", () => {
  it("lists Burrow's About and Launch at login rows as the rows show them", () => {
    const { about, launchAtLogin } = settingsIndexRows();
    const { container } = render(
      <>
        <AboutPage name="Seedling" version="1.2.0">
          <DataFolderRow onShow={() => {}} />
          <LogFolderRow appName="Seedling" onOpen={() => {}} />
        </AboutPage>
        <LaunchAtLoginRow appName="Seedling" checked={false} onChange={() => {}} />
      </>,
    );
    expect(settingsIndexProblems(container, [...about, ...launchAtLogin])).toEqual([]);
  });

  it("takes the rows' texts in the app's language", () => {
    const { about } = settingsIndexRows({ version: "Fassung" });
    const { container } = render(<AboutPage name="Seedling" version="1.2.0" texts={{ version: "Fassung" }} />);
    expect(settingsIndexProblems(container, about.slice(0, 1))).toEqual([]);
  });
});

describe("statusDiagnostics", () => {
  it("turns a row's command into its button and keeps the rest", async () => {
    const onRunCommand = vi.fn();
    const groups = statusDiagnostics(
      [
        {
          title: "Command line",
          rows: [
            { label: "seedling", value: "Not installed", tone: "warning", command: "app:installCli", commandLabel: "Install" },
            { label: "Version", value: "1.2.0", tone: "ok" },
          ],
        },
      ],
      onRunCommand,
    );
    render(<DiagnosticsGroups groups={groups} />);

    await userEvent.click(screen.getByRole("button", { name: "Install" }));

    expect(onRunCommand).toHaveBeenCalledWith("app:installCli");
    expect(screen.getAllByRole("button", { name: /Install/ })).toHaveLength(1);
    expect(screen.getByText("1.2.0")).toBeInTheDocument();
  });
});

const PAGES: SettingsPage[] = [
  { id: "general", title: "General", component: () => null, rows: [{ id: "units", title: "Units" }] },
  { id: "about", title: "About", component: () => null },
];

describe("useSettingsRoute", () => {
  it("opens at the URL's page, or the first page", () => {
    window.history.replaceState(null, "", "/?page=about");
    expect(renderHook(() => useSettingsRoute(PAGES)).result.current.page).toBe("about");
    window.history.replaceState(null, "", "/");
    expect(renderHook(() => useSettingsRoute(PAGES)).result.current.page).toBe("general");
  });

  it("opens a row on its page and reveals it again on every ask", () => {
    const { result } = renderHook(() => useSettingsRoute(PAGES, { initial: "about" }));
    act(() => result.current.open("units"));
    const first = result.current.reveal;
    expect(result.current.page).toBe("general");
    expect(first).toEqual({ row: "units" });

    act(() => result.current.open("units"));

    expect(result.current.reveal).toEqual({ row: "units" });
    expect(result.current.reveal).not.toBe(first);
  });

  it("drops the reveal when the owner picks a page", () => {
    const { result } = renderHook(() => useSettingsRoute(PAGES, { initial: "units" }));
    act(() => result.current.onPageChange("about"));
    expect(result.current.page).toBe("about");
    expect(result.current.reveal).toBeUndefined();
  });

  it("follows Rust's open requests and stops listening on unmount", async () => {
    let send: (id: string) => void = () => {};
    const stop = vi.fn();
    const listen = (open: (id: string) => void) => {
      send = open;
      return Promise.resolve(stop);
    };
    const { result, unmount } = renderHook(() => useSettingsRoute(PAGES, { initial: "general", listen }));

    act(() => send("about"));
    expect(result.current.page).toBe("about");

    unmount();
    await vi.waitFor(() => expect(stop).toHaveBeenCalled());
  });

  it("records the page shown, unless asked not to", () => {
    const events: UsageEvent[] = [];
    setUsageRecorder((event) => events.push(event));
    renderHook(() => useSettingsRoute(PAGES, { initial: "about" }));
    renderHook(() => useSettingsRoute(PAGES, { initial: "general", record: false }));
    expect(events).toEqual([{ event: "view", route: "settings/about" }]);
  });
});
