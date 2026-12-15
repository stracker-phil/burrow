import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Sidebar, type SidebarProps } from "../index";

function renderSidebar(props: Partial<SidebarProps> = {}) {
  render(
    <Sidebar {...props}>
      <ul aria-label="Lists">
        <li>Groceries</li>
        <li>Garden</li>
      </ul>
    </Sidebar>,
  );
}

describe("Sidebar", () => {
  it("is a complementary region named Sidebar", () => {
    renderSidebar();

    expect(screen.getByRole("complementary", { name: "Sidebar" })).toBeInTheDocument();
  });

  it("shows its children", () => {
    renderSidebar();

    expect(within(screen.getByRole("complementary")).getByRole("list", { name: "Lists" })).toBeInTheDocument();
  });

  it("is named by the text it is given", () => {
    renderSidebar({ texts: { label: "Seitenleiste" } });

    expect(screen.getByRole("complementary", { name: "Seitenleiste" })).toBeInTheDocument();
  });

  describe("the header", () => {
    it("shows what it is given", () => {
      renderSidebar({ header: <button type="button">Search lists</button> });

      expect(within(screen.getByRole("complementary")).getByRole("button", { name: "Search lists" })).toBeInTheDocument();
    });

    it("stays outside the scrolling body", () => {
      renderSidebar({ header: <button type="button">Search lists</button> });

      const body = screen.getByRole("list", { name: "Lists" }).parentElement!;
      expect(body).not.toContainElement(screen.getByRole("button", { name: "Search lists" }));
    });

    it("is left out without one", () => {
      renderSidebar();

      const sidebar = screen.getByRole("complementary");
      expect(sidebar.children).toHaveLength(2);
      expect(sidebar.lastElementChild).toContainElement(screen.getByRole("list", { name: "Lists" }));
    });
  });

  describe("the footer", () => {
    it("shows what it is given", () => {
      renderSidebar({ footer: <button type="button">Settings</button> });

      expect(within(screen.getByRole("complementary")).getByRole("button", { name: "Settings" })).toBeInTheDocument();
    });

    it("sits below the rows", () => {
      renderSidebar({ footer: <button type="button">Settings</button> });

      const rows = screen.getByRole("list", { name: "Lists" });
      expect(rows.compareDocumentPosition(screen.getByRole("button", { name: "Settings" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("is left out without one", () => {
      renderSidebar();

      expect(screen.getByRole("complementary").querySelector("footer")).toBeNull();
    });

    it("lies outside the scroller, so it stays in view", () => {
      renderSidebar({ footer: <button type="button">Settings</button> });

      const body = screen.getByRole("list", { name: "Lists" }).parentElement!;
      expect(body).toHaveClass("scroller");
      expect(body).not.toContainElement(screen.getByRole("button", { name: "Settings" }));
    });
  });

  it("puts the data attributes it is given on the aside", () => {
    renderSidebar({ attributes: { "data-area": "lists" } });

    expect(screen.getByRole("complementary", { name: "Sidebar" })).toHaveAttribute("data-area", "lists");
  });

  it("scrolls its rows in the body", () => {
    renderSidebar();

    expect(screen.getByRole("list", { name: "Lists" }).parentElement).toHaveClass("scroller");
  });

  describe("strip", () => {
    it("is drawn by default", () => {
      renderSidebar();

      expect(screen.getByRole("complementary").querySelector(".sidebar__strip")).not.toBeNull();
    });

    it("is dropped with strip false", () => {
      renderSidebar({ strip: false });

      expect(screen.getByRole("complementary").querySelector(".sidebar__strip")).toBeNull();
      expect(screen.getByRole("list", { name: "Lists" })).toBeInTheDocument();
    });
  });

  describe("scroll", () => {
    it("gives the body no scroller with scroll false", () => {
      renderSidebar({ scroll: false });

      expect(screen.getByRole("list", { name: "Lists" }).parentElement).not.toHaveClass("scroller");
    });
  });
});
