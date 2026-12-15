import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AboutPage, DataFolderRow, LogFolderRow, type AboutTexts } from "../index";

const german: Partial<AboutTexts> = {
  version: "Version (de)",
  data: "Daten",
  showDataFolder: "Datenordner zeigen",
  logs: "Protokolle",
  openLogFolder: "Protokollordner öffnen",
  logsDescription: (app) => `Was ${app} getan hat.`,
};

describe("AboutPage", () => {
  it("shows the app's name and its version", () => {
    render(<AboutPage name="Notebook" version="2.1.0" />);

    expect(screen.getByText("Notebook")).toBeInTheDocument();
    expect(screen.getByText("Version")).toBeInTheDocument();
    expect(screen.getByText("2.1.0")).toBeInTheDocument();
  });

  it("anchors the version row at about-version", () => {
    const { container } = render(<AboutPage name="Notebook" version="2.1.0" />);

    expect(container.querySelector('[data-anchor="about-version"]')).toHaveTextContent("Version2.1.0");
  });

  it("shows an empty version while it loads", () => {
    render(<AboutPage name="Notebook" version="" />);

    expect(screen.getByText("Version")).toBeInTheDocument();
  });

  it("draws the icon it is given", () => {
    render(<AboutPage name="Notebook" version="2.1.0" icon={<span>notebook icon</span>} />);

    expect(screen.getByText("notebook icon")).toBeInTheDocument();
  });

  it("shows the rows the app adds after the version", () => {
    render(
      <AboutPage name="Notebook" version="2.1.0">
        <DataFolderRow onShow={() => undefined} />
      </AboutPage>,
    );

    const rows = screen.getAllByText(/^(Version|Data)$/);
    expect(rows.map((row) => row.textContent)).toEqual(["Version", "Data"]);
  });

  it("uses the texts the app passes", () => {
    render(<AboutPage name="Notebook" version="2.1.0" texts={german} />);

    expect(screen.getByText("Version (de)")).toBeInTheDocument();
    expect(screen.queryByText("Version")).not.toBeInTheDocument();
  });
});

describe("DataFolderRow", () => {
  it("shows a Show Data Folder button that calls onShow", async () => {
    const onShow = vi.fn();
    render(<DataFolderRow onShow={onShow} />);

    await userEvent.click(screen.getByRole("button", { name: "Show Data Folder" }));

    expect(onShow).toHaveBeenCalled();
  });

  it("is labelled Data and shows its description", () => {
    render(<DataFolderRow onShow={() => undefined} description="Your notes and settings." />);

    expect(screen.getByText("Data")).toBeInTheDocument();
    expect(screen.getByText("Your notes and settings.")).toBeInTheDocument();
  });

  it("is anchored at about-data unless the app names another", () => {
    const { container, rerender } = render(<DataFolderRow onShow={() => undefined} />);
    expect(container.querySelector('[data-anchor="about-data"]')).toBeInTheDocument();

    rerender(<DataFolderRow onShow={() => undefined} anchor="privacy-data" />);
    expect(container.querySelector('[data-anchor="privacy-data"]')).toBeInTheDocument();
    expect(container.querySelector('[data-anchor="about-data"]')).not.toBeInTheDocument();
  });

  it("uses the texts the app passes", () => {
    render(<DataFolderRow onShow={() => undefined} texts={german} />);

    expect(screen.getByText("Daten")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Datenordner zeigen" })).toBeInTheDocument();
  });
});

describe("LogFolderRow", () => {
  it("shows an Open Log Folder button that calls onOpen", async () => {
    const onOpen = vi.fn();
    render(<LogFolderRow appName="Notebook" onOpen={onOpen} />);

    await userEvent.click(screen.getByRole("button", { name: "Open Log Folder" }));

    expect(onOpen).toHaveBeenCalled();
  });

  it("names the app in its description", () => {
    render(<LogFolderRow appName="Notebook" onOpen={() => undefined} />);

    expect(screen.getByText("Logs")).toBeInTheDocument();
    expect(screen.getByText("What Notebook did and what went wrong, for a bug report.")).toBeInTheDocument();
  });

  it("shows the description it is given in place of the one that names the app", () => {
    render(<LogFolderRow appName="Notebook" onOpen={() => undefined} description="Kept in the Notebook logs folder." />);

    expect(screen.getByText("Kept in the Notebook logs folder.")).toBeInTheDocument();
    expect(screen.queryByText(/did and what went wrong/)).not.toBeInTheDocument();
  });

  it("is anchored at about-logs unless the app names another", () => {
    const { container, rerender } = render(<LogFolderRow appName="Notebook" onOpen={() => undefined} />);
    expect(container.querySelector('[data-anchor="about-logs"]')).toBeInTheDocument();

    rerender(<LogFolderRow appName="Notebook" onOpen={() => undefined} anchor="status-logs" />);
    expect(container.querySelector('[data-anchor="status-logs"]')).toBeInTheDocument();
  });

  it("uses the texts the app passes", () => {
    render(<LogFolderRow appName="Notebook" onOpen={() => undefined} texts={german} />);

    expect(screen.getByText("Protokolle")).toBeInTheDocument();
    expect(screen.getByText("Was Notebook getan hat.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Protokollordner öffnen" })).toBeInTheDocument();
  });
});
