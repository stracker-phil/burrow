import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ShortcutRecorder, isRecordingTarget, type Chord, type ShortcutTexts } from "../index";

interface HarnessProps {
  initial?: string | null;
  texts?: Partial<ShortcutTexts>;
  accepts?: (chord: Chord) => boolean;
}

function Harness({ initial = null, texts, accepts }: HarnessProps) {
  const [reports, setReports] = useState<(string | null)[]>([]);
  const [phases, setPhases] = useState<boolean[]>([]);
  const [value, setValue] = useState<string | null>(initial);
  return (
    <>
      <ShortcutRecorder
        value={value}
        name="New Task"
        texts={texts}
        accepts={accepts}
        onRecordingChange={(recording) => setPhases((all) => [...all, recording])}
        onChange={(binding) => {
          setReports((all) => [...all, binding]);
          setValue(binding);
        }}
      />
      <button type="button">Elsewhere</button>
      <output aria-label="Reports">{reports.map((binding) => binding ?? "null").join(",")}</output>
      <output aria-label="Recording changes">{phases.join(",")}</output>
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

    it("ignores a held key's repeats and records the next fresh press", async () => {
      const user = userEvent.setup();
      render(<Harness initial={null} />);

      await user.click(idle());
      fireEvent.keyDown(recording(), { key: "Enter", repeat: true });
      fireEvent.keyDown(recording(), { key: "j", metaKey: true, repeat: true });

      expect(recording()).toHaveAttribute("data-recording");
      expect(reports()).toBeEmptyDOMElement();

      fireEvent.keyDown(recording(), { key: "j", metaKey: true });
      expect(reports()).toHaveTextContent("Mod+J");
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

  describe("onRecordingChange", () => {
    const changes = () => screen.getByLabelText("Recording changes");

    it("tells nothing while idle", () => {
      render(<Harness initial="Mod+K" />);

      expect(changes()).toBeEmptyDOMElement();
    });

    it("tells true when recording starts", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());

      expect(changes()).toHaveTextContent(/^true$/);
    });

    it("tells false on Escape", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.keyboard("{Escape}");

      expect(changes()).toHaveTextContent(/^true,false$/);
    });

    it("tells false when a key was recorded", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.keyboard("{Meta>}j{/Meta}");

      expect(changes()).toHaveTextContent(/^true,false$/);
    });

    it("tells false when the key was cleared", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.keyboard("{Backspace}");

      expect(changes()).toHaveTextContent(/^true,false$/);
    });

    it("tells false on blur", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" />);

      await user.click(idle());
      await user.click(screen.getByRole("button", { name: "Elsewhere" }));

      expect(changes()).toHaveTextContent(/^true,false$/);
    });

    it("tells false when it unmounts while recording", async () => {
      const user = userEvent.setup();
      const phases: boolean[] = [];
      const { unmount } = render(<ShortcutRecorder value="Mod+K" name="New Task" onChange={() => undefined} onRecordingChange={(recording) => phases.push(recording)} />);

      await user.click(idle());
      expect(phases).toEqual([true]);
      unmount();

      expect(phases).toEqual([true, false]);
    });

    it("tells nothing more when it unmounts after the recording ended", async () => {
      const user = userEvent.setup();
      const phases: boolean[] = [];
      const { unmount } = render(<ShortcutRecorder value="Mod+K" name="New Task" onChange={() => undefined} onRecordingChange={(recording) => phases.push(recording)} />);

      await user.click(idle());
      await user.keyboard("{Escape}");
      unmount();

      expect(phases).toEqual([true, false]);
    });
  });

  describe("accepts", () => {
    const withModifier = (chord: Chord) => chord.mod;

    it("ignores a chord it turns down and keeps recording", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" accepts={withModifier} />);

      await user.click(idle());
      await user.keyboard("j");

      expect(reports()).toBeEmptyDOMElement();
      expect(recording()).toHaveAttribute("data-recording");
      expect(screen.getByLabelText("Recording changes")).toHaveTextContent(/^true$/);
    });

    it("reports a chord it takes", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" accepts={withModifier} />);

      await user.click(idle());
      await user.keyboard("j");
      await user.keyboard("{Meta>}j{/Meta}");

      expect(reports()).toHaveTextContent("Mod+J");
      expect(idle()).toHaveTextContent("⌘J");
    });

    it("still clears on ⌫, which is no chord", async () => {
      const user = userEvent.setup();
      render(<Harness initial="Mod+K" accepts={withModifier} />);

      await user.click(idle());
      await user.keyboard("{Backspace}");

      expect(reports()).toHaveTextContent("null");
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
