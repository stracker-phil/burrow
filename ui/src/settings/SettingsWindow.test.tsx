import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DrillRow,
  focusSettingsSearch,
  Group,
  Modal,
  resetOverlays,
  Row,
  SettingsWindow,
  type SettingsPage,
  type SettingsReveal,
  type SettingsTexts,
  useOpenSettings,
} from "../index";

const scrollIntoView = vi.fn();

beforeEach(() => {
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  resetOverlays();
});

function GeneralPage() {
  return (
    <Group title="Behavior" anchor="behavior">
      <Row label="Language" anchor="language" />
      <Row label="Launch at login" anchor="login" />
    </Group>
  );
}

function AppearancePage() {
  return (
    <Group>
      <Row label="Accent color" anchor="accent" />
    </Group>
  );
}

function SyncPage() {
  return (
    <Group>
      <DrillRow label="Work account" anchor="work-account" target="sync/work" />
    </Group>
  );
}

const PAGES: SettingsPage[] = [
  {
    id: "general",
    title: "General",
    group: "App",
    intro: "Basics of the app.",
    component: GeneralPage,
    rows: [
      { id: "behavior", title: "Behavior" },
      { id: "language", title: "Language", keywords: ["locale", "translation"] },
      { id: "login", title: "Launch at login" },
    ],
  },
  {
    id: "appearance",
    title: "Appearance",
    group: "App",
    keywords: ["theme"],
    component: AppearancePage,
    rows: [{ id: "accent", title: "Accent color" }],
  },
  {
    id: "sync",
    title: "Sync",
    intro: "Keep devices in step.",
    component: SyncPage,
    rows: [{ id: "work-account", title: "Work account" }],
    detail: { title: (id) => `Account ${id}`, component: ({ id }: { id: string }) => <p>Details of {id}</p> },
  },
];

function AccountsPage() {
  const open = useOpenSettings();
  return (
    <Group>
      <button type="button" onClick={() => open("accounts/personal")}>
        Open personal account
      </button>
    </Group>
  );
}

const ACCOUNT_PAGES: SettingsPage[] = [
  ...PAGES,
  {
    id: "accounts",
    title: "Accounts",
    component: AccountsPage,
    detail: { title: (id) => `Account ${id}`, component: ({ id }: { id: string }) => <p>Details of {id}</p> },
  },
];

function connectionPage(shownFromStart: boolean): ComponentType {
  return function ConnectionPage() {
    const [more, setMore] = useState(shownFromStart);
    return (
      <Group>
        <Row label="Mode" anchor="mode">
          <button type="button" onClick={() => setMore(true)}>
            Show port
          </button>
        </Row>
        {more && <Row label="Port" anchor="port" />}
      </Group>
    );
  };
}

const connectionPages = (shownFromStart: boolean): SettingsPage[] => [
  {
    id: "connection",
    title: "Connection",
    component: connectionPage(shownFromStart),
    rows: [
      { id: "mode", title: "Mode" },
      { id: "port", title: "Port", under: "mode" },
    ],
  },
];

interface HarnessProps {
  pages?: SettingsPage[];
  initialPage?: string;
  initialReveal?: SettingsReveal;
  revealRow?: string;
  clearRevealOnPageChange?: boolean;
  texts?: Partial<SettingsTexts>;
  navFooter?: ReactNode;
  onPageChange?: (page: string) => void;
  onEscape?: () => void;
}

function Harness({
  pages = PAGES,
  initialPage = "general",
  initialReveal,
  revealRow = "language",
  clearRevealOnPageChange = false,
  texts,
  navFooter,
  onPageChange,
  onEscape,
}: HarnessProps) {
  const [page, setPage] = useState(initialPage);
  const [reveal, setReveal] = useState(initialReveal);
  const [, setRenders] = useState(0);
  const [dialog, setDialog] = useState(false);
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape") onEscape?.();
      }}
    >
      <button type="button" onClick={() => setPage("sync")}>
        Go to Sync
      </button>
      <button type="button" onClick={() => setReveal({ row: revealRow })}>
        Ask for reveal
      </button>
      <button type="button" onClick={() => setRenders((count) => count + 1)}>
        Render again
      </button>
      <button type="button" onClick={() => setDialog(true)}>
        Open dialog
      </button>
      {dialog && (
        <Modal label="Confirm" onClose={() => setDialog(false)}>
          <button type="button">Close dialog</button>
        </Modal>
      )}
      <SettingsWindow
        pages={pages}
        page={page}
        reveal={reveal}
        texts={texts}
        navFooter={navFooter}
        onPageChange={(next) => {
          onPageChange?.(next);
          setPage(next);
          if (clearRevealOnPageChange) setReveal(undefined);
        }}
      />
    </div>
  );
}

const anchored = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-anchor="${id}"]`);
const field = () => screen.getByRole("searchbox", { name: "Search Settings" });
const nav = () => screen.getByRole("navigation", { name: "Settings pages" });
const settle = () => act(async () => {});

describe("SettingsWindow", () => {
  describe("page list", () => {
    it("names the page list", () => {
      render(<Harness />);

      expect(nav()).toBeInTheDocument();
    });

    it("lists the pages under a group named by their heading", () => {
      render(<Harness />);

      const group = within(nav()).getByRole("group", { name: "App" });
      expect(within(group).getByRole("button", { name: "General" })).toBeInTheDocument();
      expect(within(group).getByRole("button", { name: "Appearance" })).toBeInTheDocument();
      expect(within(group).queryByRole("button", { name: "Sync" })).not.toBeInTheDocument();
    });

    it("lists a run of pages without a group under no heading", () => {
      render(<Harness />);

      const groups = within(nav()).getAllByRole("group");
      const unnamed = groups.find((group) => !group.hasAttribute("aria-label"));

      expect(groups).toHaveLength(2);
      expect(unnamed).toHaveTextContent(/^Sync$/);
    });

    it("marks each page's button with the page id in data-page", () => {
      render(<Harness />);

      expect(within(nav()).getByRole("button", { name: "General" })).toHaveAttribute("data-page", "general");
      expect(within(nav()).getByRole("button", { name: "Appearance" })).toHaveAttribute("data-page", "appearance");
      expect(within(nav()).getByRole("button", { name: "Sync" })).toHaveAttribute("data-page", "sync");
    });

    it("puts a page's attributes on its button in the page list", () => {
      const pages = PAGES.map((page) => (page.id === "general" ? { ...page, attributes: { "data-stage": "settings:general" } } : page));
      render(<Harness pages={pages} />);

      expect(within(nav()).getByRole("button", { name: "General" })).toHaveAttribute("data-stage", "settings:general");
      expect(within(nav()).getByRole("button", { name: "Appearance" })).not.toHaveAttribute("data-stage");
    });

    it("leaves a page's attributes off the rows a search finds", async () => {
      const pages = PAGES.map((page) => (page.id === "general" ? { ...page, attributes: { "data-stage": "settings:general" } } : page));
      render(<Harness pages={pages} />);

      await userEvent.type(field(), "lang");

      expect(within(nav()).getByRole("button", { name: "Language, General" })).not.toHaveAttribute("data-stage");
    });

    it("marks the current page", () => {
      render(<Harness initialPage="appearance" />);

      expect(within(nav()).getByRole("button", { name: "Appearance" })).toHaveAttribute("aria-current", "page");
      expect(within(nav()).getByRole("button", { name: "General" })).not.toHaveAttribute("aria-current");
    });

    it("hands the id of a clicked page to onPageChange", async () => {
      const onPageChange = vi.fn();
      render(<Harness onPageChange={onPageChange} />);

      await userEvent.click(within(nav()).getByRole("button", { name: "Appearance" }));

      expect(onPageChange).toHaveBeenCalledWith("appearance");
      expect(screen.getByRole("heading", { level: 2, name: "Appearance" })).toBeInTheDocument();
    });

    it("shows the first page for an unknown page", () => {
      render(<Harness initialPage="nowhere" />);

      expect(screen.getByRole("heading", { level: 2, name: "General" })).toBeInTheDocument();
      expect(within(nav()).getByRole("button", { name: "General" })).toHaveAttribute("aria-current", "page");
    });

    it("renders nothing without pages", () => {
      render(<Harness pages={[]} />);

      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    });
  });

  describe("page", () => {
    it("shows the page title as an h2 with its intro and content", () => {
      render(<Harness />);

      expect(screen.getByRole("heading", { level: 2, name: "General" })).toBeInTheDocument();
      expect(screen.getByText("Basics of the app.")).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Behavior" })).toBeInTheDocument();
      expect(screen.getByText("Language")).toBeInTheDocument();
    });

    it("switches the page when the page prop changes", async () => {
      render(<Harness />);

      await userEvent.click(screen.getByRole("button", { name: "Go to Sync" }));

      expect(screen.getByRole("heading", { level: 2, name: "Sync" })).toBeInTheDocument();
      expect(screen.getByText("Keep devices in step.")).toBeInTheDocument();
      expect(screen.queryByText("Language")).not.toBeInTheDocument();
    });
  });

  describe("texts", () => {
    const german: Partial<SettingsTexts> = {
      nav: "Seiten",
      search: "Einstellungen durchsuchen",
      searchPlaceholder: "Suchen",
      results: "Ergebnisse",
      noResults: "Keine Treffer",
      resultCount: (count) => `${count} Treffer`,
      back: (name) => `Zurück zu ${name}`,
    };

    it("renders the texts it is given", async () => {
      render(<Harness texts={german} initialPage="sync/work" />);

      expect(screen.getByRole("navigation", { name: "Seiten" })).toBeInTheDocument();
      expect(screen.getByPlaceholderText("Suchen")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Zurück zu Sync" })).toBeInTheDocument();

      const search = screen.getByRole("searchbox", { name: "Einstellungen durchsuchen" });
      await userEvent.type(search, "lang");
      expect(screen.getByRole("group", { name: "Ergebnisse" })).toBeInTheDocument();
      expect(within(screen.getByRole("navigation", { name: "Seiten" })).getByRole("status")).toHaveTextContent(/^\d+ Treffer$/);

      await userEvent.clear(search);
      await userEvent.type(search, "zzzz");
      expect(screen.getByText("Keine Treffer")).toBeInTheDocument();
    });

    it("reads texts whose values change between renders", async () => {
      let label = "Pages";
      const texts = {
        get nav() {
          return label;
        },
      };
      render(<Harness texts={texts} />);
      expect(screen.getByRole("navigation", { name: "Pages" })).toBeInTheDocument();

      label = "Seiten";
      await userEvent.click(screen.getByRole("button", { name: "Render again" }));

      expect(screen.getByRole("navigation", { name: "Seiten" })).toBeInTheDocument();
    });
  });

  describe("search", () => {
    it("replaces the groups with one Results group", async () => {
      render(<Harness />);

      await userEvent.type(field(), "lang");

      const results = within(nav()).getByRole("group", { name: "Results" });
      expect(within(results).getByRole("button", { name: "Language, General" })).toBeInTheDocument();
      expect(within(nav()).queryByRole("group", { name: "App" })).not.toBeInTheDocument();
      expect(within(nav()).getAllByRole("group")).toHaveLength(1);
    });

    it("shows a row hit with the page title, then the row title", async () => {
      render(<Harness />);

      await userEvent.type(field(), "lang");

      const hit = within(nav()).getByRole("button", { name: "Language, General" });
      expect(hit).toHaveTextContent("GeneralLanguage");
    });

    it("marks no row hit with a data-page, but a page hit with its id", async () => {
      render(<Harness />);

      await userEvent.type(field(), "lang");

      expect(within(nav()).getByRole("button", { name: "Language, General" })).not.toHaveAttribute("data-page");
      await userEvent.clear(field());
      await userEvent.type(field(), "theme");
      expect(within(nav()).getByRole("button", { name: "Appearance" })).toHaveAttribute("data-page", "appearance");
    });

    it("shows No Results when nothing matches", async () => {
      render(<Harness />);

      await userEvent.type(field(), "zzzz");

      expect(screen.getByText("No Results")).toBeInTheDocument();
      expect(within(nav()).queryByRole("group")).not.toBeInTheDocument();
    });

    it("announces No Results in a status line", async () => {
      render(<Harness />);

      await userEvent.type(field(), "zzzz");

      expect(within(nav()).getByRole("status")).toHaveTextContent("No Results");
    });

    it("announces the number of hits in a status line", async () => {
      render(<Harness />);

      await userEvent.type(field(), "lang");

      const hits = within(nav()).getAllByRole("button").length;
      expect(within(nav()).getByRole("status")).toHaveTextContent(`${hits} results`);
    });

    it("announces nothing while not searching", () => {
      render(<Harness />);

      expect(within(nav()).getByRole("status")).toBeEmptyDOMElement();
    });

    it("restores the groups when the query is cleared", async () => {
      render(<Harness />);
      await userEvent.type(field(), "lang");

      await userEvent.clear(field());

      expect(within(nav()).queryByRole("group", { name: "Results" })).not.toBeInTheDocument();
      expect(within(nav()).getByRole("group", { name: "App" })).toBeInTheDocument();
    });

    it("finds a row by a keyword", async () => {
      render(<Harness />);

      await userEvent.type(field(), "translation");

      expect(within(nav()).getByRole("button", { name: "Language, General" })).toBeInTheDocument();
    });

    it("opens the first hit on Return and washes its row", async () => {
      const onPageChange = vi.fn();
      const { container } = render(<Harness initialPage="appearance" onPageChange={onPageChange} />);

      await userEvent.type(field(), "lang{Enter}");

      expect(onPageChange).toHaveBeenCalledWith("general");
      expect(screen.getByRole("heading", { level: 2, name: "General" })).toBeInTheDocument();
      const row = anchored(container, "language");
      expect(row).toHaveAttribute("data-found");
      expect(scrollIntoView.mock.contexts).toContain(row);
    });

    it.each([
      ["a composition flag", { key: "Enter", isComposing: true }],
      ["key code 229", { key: "Enter", keyCode: 229 }],
    ])("does nothing on Return that ends a composition (%s)", async (_name, event) => {
      const onPageChange = vi.fn();
      render(<Harness initialPage="appearance" onPageChange={onPageChange} />);
      await userEvent.type(field(), "lang");

      fireEvent.keyDown(field(), event);

      expect(onPageChange).not.toHaveBeenCalled();
    });

    it("opens a clicked hit and washes its row", async () => {
      const onPageChange = vi.fn();
      const { container } = render(<Harness initialPage="appearance" onPageChange={onPageChange} />);
      await userEvent.type(field(), "lang");

      await userEvent.click(within(nav()).getByRole("button", { name: "Language, General" }));

      expect(onPageChange).toHaveBeenCalledWith("general");
      expect(anchored(container, "language")).toHaveAttribute("data-found");
    });

    it("washes the row again when the same hit is picked twice", async () => {
      const { container } = render(<Harness />);
      await userEvent.type(field(), "lang");
      const hit = within(nav()).getByRole("button", { name: "Language, General" });

      await userEvent.click(hit);
      anchored(container, "language")?.removeAttribute("data-found");
      await userEvent.click(hit);

      expect(anchored(container, "language")).toHaveAttribute("data-found");
    });

    it("does not wash anything for a page hit", async () => {
      const onPageChange = vi.fn();
      const { container } = render(<Harness onPageChange={onPageChange} />);
      await userEvent.type(field(), "appearance");

      await userEvent.click(within(nav()).getByRole("button", { name: "Appearance" }));
      await settle();

      expect(onPageChange).toHaveBeenCalledWith("appearance");
      expect(container.querySelector("[data-found]")).toBeNull();
    });

    it("marks a page hit of the current page and never a row hit", async () => {
      render(<Harness initialPage="appearance" />);

      await userEvent.type(field(), "appearance");
      expect(within(nav()).getByRole("button", { name: "Appearance" })).toHaveAttribute("aria-current", "page");

      await userEvent.clear(field());
      await userEvent.type(field(), "accent");
      expect(within(nav()).getByRole("button", { name: "Accent color, Appearance" })).not.toHaveAttribute("aria-current");
    });

    it("clears the query on Escape without passing the key on", async () => {
      const onEscape = vi.fn();
      render(<Harness onEscape={onEscape} />);
      await userEvent.type(field(), "lang");

      await userEvent.keyboard("{Escape}");

      expect(field()).toHaveValue("");
      expect(onEscape).not.toHaveBeenCalled();
    });

    it("passes Escape on when the query is empty", async () => {
      const onEscape = vi.fn();
      render(<Harness onEscape={onEscape} />);
      await userEvent.click(field());

      await userEvent.keyboard("{Escape}");

      expect(onEscape).toHaveBeenCalled();
    });

    it("focuses the field on ⌘F", async () => {
      render(<Harness />);

      await userEvent.keyboard("{Meta>}f{/Meta}");

      expect(field()).toHaveFocus();
    });

    it("leaves ⌘F alone while a Modal is open", async () => {
      render(<Harness />);
      await userEvent.click(screen.getByRole("button", { name: "Open dialog" }));

      await userEvent.keyboard("{Meta>}f{/Meta}");

      expect(field()).not.toHaveFocus();
      expect(screen.getByRole("button", { name: "Close dialog" })).toHaveFocus();
    });
  });

  describe("reveal", () => {
    it("washes the row of a reveal given at the start", () => {
      const { container } = render(<Harness initialReveal={{ row: "login" }} />);

      expect(anchored(container, "login")).toHaveAttribute("data-found");
      expect(anchored(container, "language")).not.toHaveAttribute("data-found");
    });

    it("washes the row again for a new reveal object naming the same row", async () => {
      const { container } = render(<Harness initialReveal={{ row: "language" }} />);
      anchored(container, "language")?.removeAttribute("data-found");

      await userEvent.click(screen.getByRole("button", { name: "Ask for reveal" }));

      expect(anchored(container, "language")).toHaveAttribute("data-found");
    });

    it("does not wash again when the same reveal object is rendered again", async () => {
      const { container } = render(<Harness initialReveal={{ row: "language" }} />);
      anchored(container, "language")?.removeAttribute("data-found");

      await userEvent.click(screen.getByRole("button", { name: "Render again" }));
      await settle();

      expect(anchored(container, "language")).not.toHaveAttribute("data-found");
    });

    it("washes a Group by its anchor", () => {
      const { container } = render(<Harness initialReveal={{ row: "behavior" }} />);

      expect(anchored(container, "behavior")).toHaveAttribute("data-found");
      expect(anchored(container, "language")).not.toHaveAttribute("data-found");
    });

    it("washes the row it names and not the row it sits under when both are shown", async () => {
      const { container } = render(<Harness pages={connectionPages(true)} initialPage="connection" initialReveal={{ row: "port" }} />);
      await settle();

      expect(anchored(container, "port")).toHaveAttribute("data-found");
      expect(anchored(container, "mode")).not.toHaveAttribute("data-found");
    });

    it("washes the row it sits under while the named row is absent", async () => {
      const { container } = render(<Harness pages={connectionPages(false)} initialPage="connection" initialReveal={{ row: "port" }} />);

      await waitFor(() => expect(anchored(container, "mode")).toHaveAttribute("data-found"));
      expect(anchored(container, "port")).toBeNull();
    });

    it("hands the wash to the named row when it shows up later", async () => {
      const { container } = render(<Harness pages={connectionPages(false)} initialPage="connection" initialReveal={{ row: "port" }} />);
      await waitFor(() => expect(anchored(container, "mode")).toHaveAttribute("data-found"));

      await userEvent.click(screen.getByRole("button", { name: "Show port" }));

      expect(anchored(container, "port")).toHaveAttribute("data-found");
      expect(anchored(container, "mode")).not.toHaveAttribute("data-found");
    });

    it("does not scroll to the named row when it shows up later", async () => {
      const { container } = render(<Harness pages={connectionPages(false)} initialPage="connection" initialReveal={{ row: "port" }} />);
      await waitFor(() => expect(anchored(container, "mode")).toHaveAttribute("data-found"));
      scrollIntoView.mockClear();

      await userEvent.click(screen.getByRole("button", { name: "Show port" }));

      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it("expires once its page is left: the named row showing up after a return is left alone", async () => {
      const pages = [...connectionPages(false), PAGES[0]];
      const { container } = render(<Harness pages={pages} initialPage="connection" initialReveal={{ row: "port" }} />);
      await waitFor(() => expect(anchored(container, "mode")).toHaveAttribute("data-found"));
      await userEvent.click(within(nav()).getByRole("button", { name: "General" }));
      await userEvent.click(within(nav()).getByRole("button", { name: "Connection" }));
      await settle();
      scrollIntoView.mockClear();

      await userEvent.click(screen.getByRole("button", { name: "Show port" }));
      await settle();

      expect(anchored(container, "port")).not.toHaveAttribute("data-found");
      expect(anchored(container, "mode")).not.toHaveAttribute("data-found");
      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it("expires a picked hit once its page is left", async () => {
      const pages = [...connectionPages(false), PAGES[0]];
      const { container } = render(<Harness pages={pages} initialPage="general" />);
      await userEvent.type(field(), "port");
      await userEvent.click(within(nav()).getByRole("button", { name: "Port, Connection" }));
      await waitFor(() => expect(anchored(container, "mode")).toHaveAttribute("data-found"));
      await userEvent.clear(field());
      await userEvent.click(within(nav()).getByRole("button", { name: "General" }));
      await userEvent.click(within(nav()).getByRole("button", { name: "Connection" }));
      await settle();

      await userEvent.click(screen.getByRole("button", { name: "Show port" }));
      await settle();

      expect(anchored(container, "port")).not.toHaveAttribute("data-found");
    });
  });

  describe("a picked hit and the app's reveal", () => {
    it("keeps the wash of a picked hit when the app clears its reveal on the page change", async () => {
      const { container } = render(<Harness initialPage="appearance" initialReveal={{ row: "accent" }} clearRevealOnPageChange />);
      await userEvent.type(field(), "lang");

      await userEvent.click(within(nav()).getByRole("button", { name: "Language, General" }));
      await settle();

      const row = anchored(container, "language");
      expect(screen.getByRole("heading", { level: 2, name: "General" })).toBeInTheDocument();
      expect(row).toHaveAttribute("data-found");
      expect(scrollIntoView.mock.contexts).toContain(row);
    });

    it("does not wash the picked row again when the window renders again after the reveal was cleared", async () => {
      const { container } = render(<Harness initialPage="appearance" initialReveal={{ row: "accent" }} clearRevealOnPageChange />);
      await userEvent.type(field(), "lang");
      await userEvent.click(within(nav()).getByRole("button", { name: "Language, General" }));
      anchored(container, "language")?.removeAttribute("data-found");

      await userEvent.click(screen.getByRole("button", { name: "Render again" }));
      await settle();

      expect(anchored(container, "language")).not.toHaveAttribute("data-found");
    });

    it("washes the row of a new reveal instead of an earlier pick", async () => {
      const { container } = render(<Harness initialPage="appearance" revealRow="login" />);
      await userEvent.type(field(), "lang");
      await userEvent.click(within(nav()).getByRole("button", { name: "Language, General" }));
      anchored(container, "language")?.removeAttribute("data-found");

      await userEvent.click(screen.getByRole("button", { name: "Ask for reveal" }));

      expect(anchored(container, "login")).toHaveAttribute("data-found");
      expect(anchored(container, "language")).not.toHaveAttribute("data-found");
    });

    it("washes the row of a new reveal after the app cleared the earlier one", async () => {
      const { container } = render(<Harness initialPage="appearance" initialReveal={{ row: "accent" }} revealRow="login" clearRevealOnPageChange />);
      await userEvent.type(field(), "lang");
      await userEvent.click(within(nav()).getByRole("button", { name: "Language, General" }));
      anchored(container, "language")?.removeAttribute("data-found");

      await userEvent.click(screen.getByRole("button", { name: "Ask for reveal" }));

      expect(anchored(container, "login")).toHaveAttribute("data-found");
      expect(anchored(container, "language")).not.toHaveAttribute("data-found");
    });
  });

  describe("useOpenSettings", () => {
    it("hands the address a custom row asks for to onPageChange and shows that detail", async () => {
      const onPageChange = vi.fn();
      render(<Harness pages={ACCOUNT_PAGES} initialPage="accounts" onPageChange={onPageChange} />);

      await userEvent.click(screen.getByRole("button", { name: "Open personal account" }));

      expect(onPageChange).toHaveBeenCalledWith("accounts/personal");
      expect(screen.getByRole("heading", { level: 2, name: "Account personal" })).toBeInTheDocument();
      expect(screen.getByText("Details of personal")).toBeInTheDocument();
    });
  });

  describe("drill-down", () => {
    it("opens the detail address when a DrillRow is clicked", async () => {
      const onPageChange = vi.fn();
      render(<Harness initialPage="sync" onPageChange={onPageChange} />);

      await userEvent.click(screen.getByRole("button", { name: "Work account" }));

      expect(onPageChange).toHaveBeenCalledWith("sync/work");
    });

    it("shows the detail's title, content and a back button on a detail address", () => {
      render(<Harness initialPage="sync/work" />);

      expect(screen.getByRole("heading", { level: 2, name: "Account work" })).toBeInTheDocument();
      expect(screen.getByText("Details of work")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Back to Sync" })).toBeInTheDocument();
    });

    it("keeps the parent page current in the list and shows no intro", () => {
      render(<Harness initialPage="sync/work" />);

      expect(within(nav()).getByRole("button", { name: "Sync" })).toHaveAttribute("aria-current", "page");
      expect(screen.queryByText("Keep devices in step.")).not.toBeInTheDocument();
    });

    it("returns to the page when the back button is clicked", async () => {
      const onPageChange = vi.fn();
      render(<Harness initialPage="sync/work" onPageChange={onPageChange} />);

      await userEvent.click(screen.getByRole("button", { name: "Back to Sync" }));

      expect(onPageChange).toHaveBeenCalledWith("sync");
      expect(screen.getByRole("heading", { level: 2, name: "Sync" })).toBeInTheDocument();
      expect(screen.getByText("Keep devices in step.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Back to/ })).not.toBeInTheDocument();
    });

    it("shows the first page for a detail address on a page without a detail", () => {
      render(<Harness initialPage="appearance/x" />);

      expect(screen.getByRole("heading", { level: 2, name: "General" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Back to/ })).not.toBeInTheDocument();
    });
  });

  describe("navFooter", () => {
    const footer = <p>Profile: Nora Vale</p>;
    const follows = (before: Element, after: Element) => Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING);

    it("is shown in the page list, after the pages", () => {
      render(<Harness navFooter={footer} />);

      const text = within(nav()).getByText("Profile: Nora Vale");
      expect(follows(within(nav()).getByRole("button", { name: "Sync" }), text)).toBe(true);
    });

    it("stays after the hits while a search is going on", async () => {
      render(<Harness navFooter={footer} />);

      await userEvent.type(field(), "lang");

      const text = within(nav()).getByText("Profile: Nora Vale");
      expect(follows(within(nav()).getByRole("button", { name: "Language, General" }), text)).toBe(true);
    });

    it("stays when the search finds nothing", async () => {
      render(<Harness navFooter={footer} />);

      await userEvent.type(field(), "zzzz");

      expect(within(nav()).getByText("No Results")).toBeInTheDocument();
      expect(within(nav()).getByText("Profile: Nora Vale")).toBeInTheDocument();
    });

    it("is not a search hit", async () => {
      render(<Harness navFooter={footer} />);

      await userEvent.type(field(), "Nora");

      expect(within(nav()).getByText("No Results")).toBeInTheDocument();
      expect(within(nav()).queryByRole("group", { name: "Results" })).not.toBeInTheDocument();
    });

    it("is absent without the prop", () => {
      render(<Harness />);

      expect(within(nav()).queryByText("Profile: Nora Vale")).not.toBeInTheDocument();
    });
  });

  describe("focusSettingsSearch", () => {
    it("focuses the search field, selects its text and says it did", async () => {
      render(<Harness />);
      await userEvent.type(field(), "lang");
      await userEvent.click(screen.getByRole("button", { name: "Render again" }));
      expect(field()).not.toHaveFocus();

      let focused = false;
      act(() => {
        focused = focusSettingsSearch();
      });

      expect(focused).toBe(true);
      expect(field()).toHaveFocus();
      expect(field()).toHaveProperty("selectionStart", 0);
      expect(field()).toHaveProperty("selectionEnd", 4);
    });

    it("says no once the window is gone", () => {
      const { unmount } = render(<Harness />);
      unmount();

      expect(focusSettingsSearch()).toBe(false);
    });

    it("says no while no window was shown", () => {
      expect(focusSettingsSearch()).toBe(false);
    });
  });
});
