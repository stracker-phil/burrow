import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsFilter } from "../index";

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <SettingsFilter value={value} onChange={setValue} label="Search commands" placeholder="Filter" />;
}

const field = () => screen.getByRole("searchbox", { name: "Search commands" });

let seen: string[] = [];
const listener = (event: KeyboardEvent) => seen.push(event.key);

function listenOnWindow() {
  seen = [];
  window.addEventListener("keydown", listener);
}

afterEach(() => window.removeEventListener("keydown", listener));

describe("SettingsFilter", () => {
  it("is a search field named by its label with the placeholder", () => {
    render(<Harness />);

    expect(field()).toHaveAttribute("placeholder", "Filter");
  });

  it("reports what is typed", async () => {
    render(<Harness />);

    await userEvent.type(field(), "arch");

    expect(field()).toHaveValue("arch");
  });

  describe("Escape", () => {
    it("clears the text", async () => {
      render(<Harness initial="arch" />);
      await userEvent.click(field());

      await userEvent.keyboard("{Escape}");

      expect(field()).toHaveValue("");
    });

    it("does not reach a listener on the window while there is text", async () => {
      render(<Harness initial="arch" />);
      await userEvent.click(field());
      listenOnWindow();

      await userEvent.keyboard("{Escape}");

      expect(seen).not.toContain("Escape");
    });

    it("is not stopped when the field is empty", async () => {
      render(<Harness />);
      await userEvent.click(field());
      listenOnWindow();

      await userEvent.keyboard("{Escape}");

      expect(seen).toContain("Escape");
    });

    it("reaches the window on the second press", async () => {
      render(<Harness initial="arch" />);
      await userEvent.click(field());
      listenOnWindow();

      await userEvent.keyboard("{Escape}{Escape}");

      expect(seen.filter((key) => key === "Escape")).toHaveLength(1);
    });

    it.each([
      ["a composition flag", { key: "Escape", isComposing: true }],
      ["key code 229", { key: "Escape", keyCode: 229 }],
    ])("keeps the text when it ends a composition (%s)", (_name, event) => {
      render(<Harness initial="arch" />);

      fireEvent.keyDown(field(), event);

      expect(field()).toHaveValue("arch");
    });
  });
});
