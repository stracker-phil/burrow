import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  askedConfirmation,
  askedPrompt,
  confirm,
  focusSettingsSearch,
  isMenuOpen,
  listPageCommands,
  openMenu,
  openOverlays,
  prompt,
  recordUsage,
  registerPageCommands,
  setUsageRecorder,
  shownToasts,
  toast,
  useOverlay,
  type UsageEvent,
} from "../index";
import { installDomStubs, resetWindowState } from "./index";

function OpenSheet() {
  useOverlay("sheet");
  return <p>sheet</p>;
}

describe("resetWindowState", () => {
  it("forgets the open menu, toasts, questions, prompts and page commands", () => {
    openMenu([{ text: "Rename", run: () => {} }], { x: 10, y: 10 });
    toast("info", "Saved the planting plan");
    void confirm({ title: "Delete bed?", text: "The bed goes.", action: "Delete" });
    void prompt({ title: "Rename bed", action: "Rename" });
    registerPageCommands([{ id: "beds.new", title: "New Bed", run: () => {} }]);

    resetWindowState();

    expect(isMenuOpen()).toBe(false);
    expect(shownToasts()).toEqual([]);
    expect(askedConfirmation()).toBeNull();
    expect(askedPrompt()).toBeNull();
    expect(listPageCommands()).toEqual([]);
  });

  it("answers an open question with false", async () => {
    const answer = confirm({ title: "Delete bed?", text: "The bed goes.", action: "Delete" });
    resetWindowState();
    await expect(answer).resolves.toBe(false);
  });

  it("forgets the overlays of a window whose parts stay mounted", () => {
    render(<OpenSheet />);
    expect(screen.getByText("sheet")).toBeInTheDocument();
    expect(openOverlays()).toHaveLength(1);

    resetWindowState();

    expect(openOverlays()).toEqual([]);
  });

  it("drops the usage recorder", () => {
    const recorded: UsageEvent[] = [];
    setUsageRecorder((event) => recorded.push(event));

    resetWindowState();
    recordUsage({ event: "quit" });

    expect(recorded).toEqual([]);
  });

  it("lets go of the Settings search field", () => {
    resetWindowState();
    expect(focusSettingsSearch()).toBe(false);
  });
});

describe("installDomStubs", () => {
  it("leaves what jsdom lacks usable and the platform a Mac's", async () => {
    installDomStubs();
    expect(() => new ResizeObserver(() => {}).observe(document.body)).not.toThrow();
    expect(window.matchMedia("(prefers-color-scheme: dark)").matches).toBe(false);
    expect(() => document.body.scrollIntoView()).not.toThrow();
    await expect(navigator.clipboard.writeText("seed list")).resolves.toBeUndefined();
    expect(navigator.platform).toBe("MacIntel");
  });
});
