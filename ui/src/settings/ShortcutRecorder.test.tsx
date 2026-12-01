import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ShortcutRecorder, isRecordingTarget, type ShortcutTexts } from "../index";

interface HarnessProps {
  initial?: string | null;
  texts?: Partial<ShortcutTexts>;
}

function Harness({ initial = null, texts }: HarnessProps) {
  const [reports, setReports] = useState<(string | null)[]>([]);
  const [value, setValue] = useState<string | null>(initial);
  return (
    <>
      <ShortcutRecorder
        value={value}
        name="New Task"
        texts={texts}
        onChange={(binding) => {
          setReports((all) => [...all, binding]);
          setValue(binding);
        }}
      />
      <button type="button">Elsewhere</button>
      <output aria-label="Reports">{reports.map((binding) => binding ?? "null").join(",")}</output>
    </>
  );
}

const idle = () => screen.getByRole("button", { name: "Record shortcut for New Task" });
const recording = () => screen.getByRole("button", { name: "Press the new shortcut for New Task" });
const reports = () => screen.getByLabelText("Reports");

describe("ShortcutRecorder", () => {
  describe("idle", () => {
    it("shows the binding as macOS writes it", () => {
      render(<Harness initial="Mod+Shift+K" />);

      expect(idle()).toHaveTextContent("⇧⌘K");
    });

    it("shows a Tauri accelerator the same way", () => {
      render(<Harness initial="CmdOrCtrl+Shift+K" />);

      expect(idle()).toHaveTextContent("⇧⌘K");
    });

    it("shows None for a command without a key", () => {
      render(<Harness initial={null} />);

      expect(idle()).toHaveTextContent("None");
    });

    it("is not recording", () => {
      render(<Harness initial="Mod+K" />);

      expect(idle()).not.toHaveAttribute("data-recording");
      expect(isRecordingTarget(idle())).toBe(false);
    });

    it("ignores key presses and does not stop them", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.tab();
      expect(idle()).toHaveFocus();
      await user.keyboard("{Meta>}j{/Meta}");

      expect(reports()).toBeEmptyDOMElement();
      expect(fireEvent.keyDown(idle(), { key: "j", metaKey: true })).toBe(true);
    });
  });

  describe("recording", () => {
    it("starts on a click: marks itself, asks for keys and renames itself", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());

      expect(recording()).toHaveAttribute("data-recording");
      expect(recording()).toHaveTextContent("Press keys…");
      expect(screen.queryByRole("button", { name: "Record shortcut for New Task" })).not.toBeInTheDocument();
    });

    it("is a recording target while it records", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());

      expect(isRecordingTarget(recording())).toBe(true);
    });

    it("keeps recording on a second click", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.click(recording());

      expect(recording()).toHaveAttribute("data-recording");
      expect(recording()).toHaveTextContent("Press keys…");
    });

    it("reports a pressed combination in stored form and ends the recording", async () => {
      const user = userEvent.setup();
      render(<Harness initial={null} />);

      await user.click(idle());
      await user.keyboard("{Meta>}{Shift>}k{/Shift}{/Meta}");

      expect(reports()).toHaveTextContent("Mod+Shift+K");
      expect(idle()).toHaveTextContent("⇧⌘K");
      expect(idle()).not.toHaveAttribute("data-recording");
    });

    it("keeps listening after a modifier on its own", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.keyboard("{Shift>}");

      expect(recording()).toHaveAttribute("data-recording");
      expect(reports()).toBeEmptyDOMElement();

      await user.keyboard("k{/Shift}");
      expect(reports()).toHaveTextContent("Shift+K");
    });

    it("keeps the key from reaching the window", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());

      expect(fireEvent.keyDown(recording(), { key: "j", metaKey: true })).toBe(false);
    });

    it("records a named key such as Return with its modifier", async () => {
      const user = userEvent.setup();
      render(<Harness initial={null} />);

      await user.click(idle());
      await user.keyboard("{Alt>}{Enter}{/Alt}");

      expect(reports()).toHaveTextContent("Alt+Enter");
    });
  });

  describe("leaving without a key", () => {
    it("cancels on Escape without reporting anything", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.keyboard("{Escape}");

      expect(reports()).toBeEmptyDOMElement();
      expect(idle()).toHaveTextContent("⌘K");
      expect(idle()).not.toHaveAttribute("data-recording");
    });

    it.each(["{Backspace}", "{Delete}"])("reports null for %s", async (key) => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.keyboard(key);

      expect(reports()).toHaveTextContent("null");
      expect(idle()).toHaveTextContent("None");
    });

    it("records ⌘Backspace as a binding instead of clearing", async () => {
      const user = userEvent.setup();
      render(<Harness initial={null} />);

      await user.click(idle());
      await user.keyboard("{Meta>}{Backspace}{/Meta}");

      expect(reports()).toHaveTextContent("Mod+Backspace");
      expect(idle()).toHaveTextContent("⌘⌫");
    });

    it("ends on blur without reporting anything", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.click(screen.getByRole("button", { name: "Elsewhere" }));

      expect(reports()).toBeEmptyDOMElement();
      expect(idle()).not.toHaveAttribute("data-recording");
    });

    it("does not take Tab as a key and leaves with the focus", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      expect(fireEvent.keyDown(recording(), { key: "Tab" })).toBe(true);
      await user.tab();

      expect(reports()).toBeEmptyDOMElement();
      expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
      expect(idle()).not.toHaveAttribute("data-recording");
    });
  });

  it("shows the texts the app passes", async () => {
    const user = userEvent.setup();
    render(<Harness texts={{ record: (c) => `${c} aufnehmen`, press: (c) => `Neue Tastenkombination für ${c}`, pressKeys: "Tasten drücken…", none: "Keine" }} />);

    expect(screen.getByRole("button", { name: "New Task aufnehmen" })).toHaveTextContent("Keine");

    await user.click(screen.getByRole("button", { name: "New Task aufnehmen" }));

    expect(screen.getByRole("button", { name: "Neue Tastenkombination für New Task" })).toHaveTextContent("Tasten drücken…");
  });
});
