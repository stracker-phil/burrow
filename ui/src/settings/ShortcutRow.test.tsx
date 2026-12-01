import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { reassignQuestion, ShortcutRow } from "../index";

interface HarnessProps {
  binding: string | null;
  defaultBinding: string | null;
}

function Harness({ binding, defaultBinding }: HarnessProps) {
  const [reports, setReports] = useState<(string | null)[]>([]);
  return (
    <>
      <ShortcutRow
        title="New Task"
        description="Works in every window"
        binding={binding}
        defaultBinding={defaultBinding}
        onChange={(next) => setReports((all) => [...all, next])}
      />
      <output aria-label="Reports">{reports.map((next) => next ?? "null").join(",")}</output>
    </>
  );
}

const reports = () => screen.getByLabelText("Reports");
const resetButton = () => screen.queryByRole("button", { name: "Reset New Task" });
const removeButton = () => screen.queryByRole("button", { name: "Remove shortcut for New Task" });

describe("ShortcutRow", () => {
  it("shows the command, its description and the recorder", () => {
    render(<Harness binding="Mod+K" defaultBinding="Mod+K" />);

    expect(screen.getByText("New Task")).toBeInTheDocument();
    expect(screen.getByText("Works in every window")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Record shortcut for New Task" })).toHaveTextContent("⌘K");
  });

  describe("Reset", () => {
    it("is hidden while the binding is the default", () => {
      render(<Harness binding="Mod+K" defaultBinding="Mod+K" />);

      expect(resetButton()).not.toBeInTheDocument();
    });

    it("counts an accelerator and a stored binding of the same key as equal", () => {
      render(<Harness binding="CmdOrCtrl+K" defaultBinding="Mod+K" />);

      expect(resetButton()).not.toBeInTheDocument();
    });

    it("shows when the binding differs from the default and hands the default back", async () => {
      const user = userEvent.setup();
      render(<Harness binding="Mod+J" defaultBinding="Mod+K" />);

      await user.click(resetButton()!);

      expect(reports()).toHaveTextContent("Mod+K");
    });

    it("shows for a removed key whose default is a key", async () => {
      const user = userEvent.setup();
      render(<Harness binding={null} defaultBinding="Mod+K" />);

      await user.click(resetButton()!);

      expect(reports()).toHaveTextContent("Mod+K");
    });

    it("hands back null when the default is no key", async () => {
      const user = userEvent.setup();
      render(<Harness binding="Mod+J" defaultBinding={null} />);

      await user.click(resetButton()!);

      expect(reports()).toHaveTextContent("null");
    });

    it("has a tooltip", () => {
      render(<Harness binding="Mod+J" defaultBinding="Mod+K" />);

      expect(resetButton()).toHaveAttribute("title", "Reset to default");
    });
  });

  describe("Remove", () => {
    it("is hidden without a binding", () => {
      render(<Harness binding={null} defaultBinding={null} />);

      expect(removeButton()).not.toBeInTheDocument();
    });

    it("shows with a binding and reports null", async () => {
      const user = userEvent.setup();
      render(<Harness binding="Mod+K" defaultBinding="Mod+K" />);

      await user.click(removeButton()!);

      expect(reports()).toHaveTextContent("null");
    });

    it("has a tooltip", () => {
      render(<Harness binding="Mod+K" defaultBinding="Mod+K" />);

      expect(removeButton()).toHaveAttribute("title", "Remove shortcut");
    });
  });

  describe("slots", () => {
    const slots = (container: HTMLElement) => Array.from(container.querySelector(".settings-shortcut")!.children);

    it.each([
      ["at the default", "Mod+K", "Mod+K", false, true],
      ["without a key and no default", null, null, false, false],
      ["changed from the default", "Mod+J", "Mod+K", true, true],
      ["removed with a default", null, "Mod+K", true, false],
    ])("keeps three children in the same order %s", (_name, binding, defaultBinding, resetShown, removeShown) => {
      const { container } = render(<Harness binding={binding} defaultBinding={defaultBinding} />);

      const [first, second, third] = slots(container);
      expect(slots(container)).toHaveLength(3);
      expect(third).toBe(screen.getByRole("button", { name: "Record shortcut for New Task" }));
      expect(first === resetButton()).toBe(resetShown);
      expect(second === removeButton()).toBe(removeShown);
    });

    it("fills a hidden button's place with an aria-hidden placeholder", () => {
      const { container } = render(<Harness binding="Mod+K" defaultBinding="Mod+K" />);

      const [placeholder] = slots(container);
      expect(placeholder).toHaveAttribute("aria-hidden", "true");
      expect(screen.getAllByRole("button")).toHaveLength(2);
    });
  });

  it("shows the texts the app passes", () => {
    render(
      <ShortcutRow
        title="New Task"
        binding="Mod+J"
        defaultBinding="Mod+K"
        onChange={() => undefined}
        texts={{ reset: (c) => `${c} zurücksetzen`, remove: (c) => `${c} entfernen`, resetTitle: "Auf Standard", removeTitle: "Entfernen" }}
      />,
    );

    expect(screen.getByRole("button", { name: "New Task zurücksetzen" })).toHaveAttribute("title", "Auf Standard");
    expect(screen.getByRole("button", { name: "New Task entfernen" })).toHaveAttribute("title", "Entfernen");
  });
});

describe("reassignQuestion", () => {
  it("names the key and every holder and offers to reassign", () => {
    const question = reassignQuestion({ binding: "Mod+K", command: "New Task", holders: ["Archive", "Quick Find"] });

    expect(question).toEqual({
      title: "⌘K is used by “Archive” and “Quick Find”",
      text: "Reassign it to “New Task”? “Archive” and “Quick Find” will have no shortcut.",
      action: "Reassign",
    });
  });

  it("names a single holder", () => {
    const question = reassignQuestion({ binding: "Mod+Shift+K", command: "New Task", holders: ["Archive"] });

    expect(question.title).toBe("⇧⌘K is used by “Archive”");
  });

  it("uses the texts the app passes", () => {
    const question = reassignQuestion(
      { binding: "Mod+K", command: "New Task", holders: ["Archive"] },
      {
        usedBy: (keys, holders) => `${keys} gehört ${holders.join(", ")}`,
        reassignText: (command) => `Soll ${command} die Taste bekommen?`,
        reassign: "Neu zuweisen",
      },
    );

    expect(question).toEqual({ title: "⌘K gehört Archive", text: "Soll New Task die Taste bekommen?", action: "Neu zuweisen" });
  });
});
