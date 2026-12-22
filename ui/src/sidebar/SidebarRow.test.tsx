import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SidebarRow, SidebarSection } from "../index";

describe("SidebarRow", () => {
  it("is a button named by its label that selects its view", async () => {
    const onSelect = vi.fn();
    render(<SidebarRow label="Recipes" onSelect={onSelect} />);

    await userEvent.click(screen.getByRole("button", { name: "Recipes" }));

    expect(onSelect).toHaveBeenCalled();
  });

  it("marks only the selected row as the current page", () => {
    render(
      <>
        <SidebarRow label="Recipes" selected onSelect={() => {}} />
        <SidebarRow label="Shopping" onSelect={() => {}} />
      </>,
    );
    expect(screen.getByRole("button", { name: "Recipes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Shopping" })).not.toHaveAttribute("aria-current");
  });

  it("shows a number as a count beside the label", () => {
    render(<SidebarRow label="Recipes" trailing={12} onSelect={() => {}} />);
    expect(within(screen.getByRole("button", { name: /^Recipes/ })).getByText("12")).toBeInTheDocument();
  });

  it("shows other trailing content as it is", () => {
    render(<SidebarRow label="Recipes" trailing={<kbd>⌘1</kbd>} onSelect={() => {}} />);
    expect(screen.getByText("⌘1")).toBeInTheDocument();
  });

  it("keeps a dimmed row selectable", async () => {
    const onSelect = vi.fn();
    render(<SidebarRow label="Archive" dimmed onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "Archive" }));
    expect(onSelect).toHaveBeenCalled();
  });

  it("hands a right-click to onContextMenu", async () => {
    const onContextMenu = vi.fn();
    render(<SidebarRow label="Recipes" onSelect={() => {}} onContextMenu={onContextMenu} />);
    await userEvent.pointer({ keys: "[MouseRight]", target: screen.getByRole("button", { name: "Recipes" }) });
    expect(onContextMenu).toHaveBeenCalled();
  });

  it("carries its automation anchors", () => {
    render(<SidebarRow label="Recipes" onSelect={() => {}} attributes={{ "data-source": "recipes" }} />);
    expect(screen.getByRole("button", { name: "Recipes" })).toHaveAttribute("data-source", "recipes");
  });
});

describe("SidebarSection", () => {
  it("groups its rows under its title, with an action beside it", () => {
    render(
      <SidebarSection title="Collections" action={<button>Add Collection</button>}>
        <SidebarRow label="Soups" onSelect={() => {}} />
      </SidebarSection>,
    );
    const group = screen.getByRole("group", { name: "Collections" });
    expect(group).toContainElement(screen.getByRole("button", { name: "Soups" }));
    expect(group).toContainElement(screen.getByRole("button", { name: "Add Collection" }));
  });
});
