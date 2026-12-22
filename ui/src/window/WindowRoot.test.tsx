import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirm, openMenu, prompt, registerPageCommands, runPageCommand, setFocusFallback, setUsageRecorder, toast, WindowRoot, type UsageEvent } from "../index";

let broken = false;

function Page() {
  if (broken) throw new Error("Bed list failed");
  return (
    <main>
      <button>Plant</button>
      <input aria-label="Bed name" />
    </main>
  );
}

beforeEach(() => {
  broken = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

function renderRoot(props: Partial<Parameters<typeof WindowRoot>[0]> = {}) {
  const errors: unknown[] = [];
  const result = render(
    <WindowRoot onError={(error) => errors.push(error)} {...props}>
      <Page />
    </WindowRoot>,
  );
  return { errors, ...result };
}

describe("WindowRoot", () => {
  it("shows the page", () => {
    renderRoot();
    expect(screen.getByRole("button", { name: "Plant" })).toBeInTheDocument();
  });

  it("shows toasts, menus, questions and prompts without hosts of the app's own", async () => {
    renderRoot();
    act(() => {
      toast("success", "Planted the north bed");
    });
    expect(await screen.findByText("Planted the north bed")).toBeInTheDocument();

    act(() => openMenu([{ text: "Water", run: () => {} }], { x: 5, y: 5 }));
    expect(await screen.findByRole("menuitem", { name: "Water" })).toBeInTheDocument();

    act(() => void confirm({ title: "Clear the bed?", text: "Every plant goes.", action: "Clear" }));
    expect(await screen.findByRole("heading", { name: "Clear the bed?" })).toBeInTheDocument();
  });

  it("shows a prompt", async () => {
    renderRoot();
    act(() => void prompt({ title: "Rename the bed", action: "Rename" }));
    expect(await screen.findByRole("heading", { name: "Rename the bed" })).toBeInTheDocument();
  });

  it("shows the crash screen with the log button when the page throws, and reports the crash", () => {
    broken = true;
    const reports: string[] = [];
    const onOpenLog = vi.fn();
    renderRoot({ onCrash: (report) => reports.push(report), onOpenLog, texts: { crash: { title: "Etwas ging schief" } } });

    expect(screen.getByRole("heading", { name: "Etwas ging schief" })).toBeInTheDocument();
    expect(reports.join("")).toContain("Bed list failed");
    fireEvent.click(screen.getByRole("button", { name: "Open Log Folder" }));
    expect(onOpenLog).toHaveBeenCalled();
  });

  it("reports an uncaught error to onError", () => {
    const { errors } = renderRoot();
    act(() => {
      window.dispatchEvent(new ErrorEvent("error", { message: "seed list unreadable" }));
    });
    expect(errors).toEqual(["seed list unreadable"]);
  });

  it("hands a failed page command to onCommandError", async () => {
    const failed: string[] = [];
    renderRoot({ onCommandError: (error, command) => failed.push(`${command.id}: ${(error as Error).message}`) });
    registerPageCommands([
      {
        id: "beds.water",
        title: "Water Beds",
        run: () => {
          throw new Error("no water");
        },
      },
    ]);

    runPageCommand("beds.water");

    await vi.waitFor(() => expect(failed).toEqual(["beds.water: no water"]));
  });

  it("sends the focus to the fallback when a menu's opener is gone", async () => {
    const focusFallback = vi.fn();
    renderRoot({ focusFallback });
    act(() => openMenu([{ text: "Water", run: () => {} }], { x: 5, y: 5 }));
    await screen.findByRole("menuitem", { name: "Water" });

    await userEvent.keyboard("{Escape}");

    expect(focusFallback).toHaveBeenCalled();
  });

  it("keeps a fallback a page part set when it has none of its own", async () => {
    const fromPage = vi.fn();
    function PageWithFallback() {
      useEffect(() => {
        setFocusFallback(fromPage);
      }, []);
      return <p>beds</p>;
    }
    render(
      <WindowRoot onError={() => {}}>
        <PageWithFallback />
      </WindowRoot>,
    );
    act(() => openMenu([{ text: "Water", run: () => {} }], { x: 5, y: 5 }));
    await screen.findByRole("menuitem", { name: "Water" });

    await userEvent.keyboard("{Escape}");

    expect(fromPage).toHaveBeenCalled();
  });

  it("keeps the WebView's own menu shut outside text fields", () => {
    renderRoot();
    expect(fireEvent.contextMenu(screen.getByRole("button", { name: "Plant" }))).toBe(false);
    expect(fireEvent.contextMenu(screen.getByRole("textbox", { name: "Bed name" }))).toBe(true);
  });

  it("dims the page while the window is not key", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    const { unmount } = renderRoot();
    expect(document.documentElement).toHaveAttribute("data-window-blurred");
    unmount();
    expect(document.documentElement).not.toHaveAttribute("data-window-blurred");
  });

  it("records a sheet opening in the usage log", async () => {
    const events: UsageEvent[] = [];
    setUsageRecorder((event) => events.push(event));
    renderRoot();

    act(() => void confirm({ title: "Clear the bed?", text: "Every plant goes.", action: "Clear" }));
    await screen.findByRole("heading", { name: "Clear the bed?" });

    expect(events).toContainEqual({ event: "overlay", kind: "sheet", action: "open" });
  });
});
