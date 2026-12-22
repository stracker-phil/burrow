import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openOverlays, registerPageCommands, resetOverlays, resetPageCommands, setBindingOverrides, setMenuKeys, TooltipHost, type PageCommand } from "../index";

function renderHost() {
  render(
    <>
      <button type="button" title="Start the timer" />
      <button type="button" title="Sort the rows">
        Sort
      </button>
      <button type="button" title="Open the settings" />
      <span>No tip here</span>
      <TooltipHost />
    </>,
  );
}

const iconOnly = () => screen.getByRole("button", { name: "Start the timer" });
const second = () => screen.getByRole("button", { name: "Open the settings" });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function boxAt(element: Element, top: number, bottom: number, left = 100) {
  element.getBoundingClientRect = () => ({ left, right: left + 20, top, bottom, width: 20, height: bottom - top, x: left, y: top, toJSON: () => ({}) });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetOverlays();
  resetPageCommands();
});

describe("TooltipHost", () => {
  describe("titles", () => {
    it("moves the title to data-tooltip so the native tooltip never shows", () => {
      renderHost();

      fireEvent.pointerOver(iconOnly());

      expect(iconOnly()).not.toHaveAttribute("title");
      expect(iconOnly()).toHaveAttribute("data-tooltip", "Start the timer");
    });

    it("keeps an element named only by its title named, as aria-label", () => {
      renderHost();

      fireEvent.pointerOver(iconOnly());

      expect(iconOnly()).toHaveAttribute("aria-label", "Start the timer");
    });

    it("leaves the name of an element with its own text alone", () => {
      renderHost();
      const sort = screen.getByRole("button", { name: "Sort" });

      fireEvent.pointerOver(sort);

      expect(sort).not.toHaveAttribute("aria-label");
      expect(sort).toHaveAttribute("data-tooltip", "Sort the rows");
    });

    describe("when the app renders a new title", () => {
      function Harness({ title, label }: { title: string; label?: string }) {
        return (
          <>
            <button type="button" title={title} aria-label={label} />
            <TooltipHost />
          </>
        );
      }

      it("renames an icon-only element after its title changes", () => {
        const { rerender } = render(<Harness title="Start the timer" />);
        fireEvent.pointerOver(screen.getByRole("button"));

        rerender(<Harness title="Stop the timer" />);
        fireEvent.pointerOver(screen.getByRole("button"));

        expect(screen.getByRole("button")).toHaveAttribute("aria-label", "Stop the timer");
        expect(screen.getByRole("button")).toHaveAttribute("data-tooltip", "Stop the timer");
      });

      it("keeps the aria-label the app set after the title changes", () => {
        const { rerender } = render(<Harness title="Start the timer" label="Timer" />);
        fireEvent.pointerOver(screen.getByRole("button"));

        rerender(<Harness title="Stop the timer" label="Timer" />);
        fireEvent.pointerOver(screen.getByRole("button"));

        expect(screen.getByRole("button")).toHaveAttribute("aria-label", "Timer");
        expect(screen.getByRole("button")).toHaveAttribute("data-tooltip", "Stop the timer");
      });
    });
  });

  describe("when the app drops a title", () => {
    function Harness({ title }: { title?: string }) {
      return (
        <>
          <button type="button" title={title}>
            Sort
          </button>
          <button type="button" title={title} />
          <TooltipHost />
        </>
      );
    }

    it("leaves no data-tooltip behind, and no aria-label on an element with text", () => {
      const { rerender } = render(<Harness title="Why it is off" />);
      const sort = screen.getByRole("button", { name: "Sort" });
      fireEvent.pointerOver(sort);
      expect(sort).toHaveAttribute("data-tooltip", "Why it is off");

      rerender(<Harness />);

      expect(sort).not.toHaveAttribute("data-tooltip");
      expect(sort).not.toHaveAttribute("aria-label");
    });

    it("takes the name it got from the title away from an icon-only element", () => {
      const { rerender } = render(<Harness title="Why it is off" />);
      const icon = screen.getByRole("button", { name: "Why it is off" });
      fireEvent.pointerOver(icon);

      rerender(<Harness />);

      expect(icon).not.toHaveAttribute("data-tooltip");
      expect(icon).not.toHaveAttribute("aria-label");
    });

    it("shows no tooltip when hovered", async () => {
      const { rerender } = render(<Harness title="Why it is off" />);
      fireEvent.pointerOver(screen.getByRole("button", { name: "Sort" }));
      rerender(<Harness />);
      fireEvent.pointerDown(document.body);
      await wait(700);

      fireEvent.pointerOver(screen.getByRole("button", { name: "Sort" }));
      await wait(450);

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  describe("pointer timing", () => {
    it("shows the title as a tooltip only after the pointer has rested 450ms", async () => {
      renderHost();

      fireEvent.pointerOver(iconOnly());
      await wait(300);
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      await wait(200);

      expect(screen.getByRole("tooltip")).toHaveTextContent("Start the timer");
    });

    it("shows nothing when the pointer leaves before the delay is over", async () => {
      renderHost();

      fireEvent.pointerOver(iconOnly());
      await wait(200);
      fireEvent.pointerOver(screen.getByText("No tip here"));
      await wait(600);

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("shows the next element's tooltip at once while one is showing", async () => {
      renderHost();
      fireEvent.pointerOver(iconOnly());
      await wait(450);

      fireEvent.pointerOver(second());

      expect(screen.getByRole("tooltip")).toHaveTextContent("Open the settings");
    });

    it("shows the next element's tooltip at once within 600ms of the last one", async () => {
      renderHost();
      fireEvent.pointerOver(iconOnly());
      await wait(450);
      fireEvent.pointerOver(screen.getByText("No tip here"));
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      await wait(400);

      fireEvent.pointerOver(second());

      expect(screen.getByRole("tooltip")).toHaveTextContent("Open the settings");
    });

    it("waits the full delay again once the tooltips have been gone for over 600ms", async () => {
      renderHost();
      fireEvent.pointerOver(iconOnly());
      await wait(450);
      fireEvent.pointerOver(screen.getByText("No tip here"));
      await wait(700);

      fireEvent.pointerOver(second());
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      await wait(450);

      expect(screen.getByRole("tooltip")).toHaveTextContent("Open the settings");
    });

    it.each([
      ["a press", (el: HTMLElement) => fireEvent.pointerDown(el)],
      ["a key", (el: HTMLElement) => fireEvent.keyDown(el, { key: "a" })],
      ["leaving the element", () => fireEvent.pointerOver(screen.getByText("No tip here"))],
      ["scrolling", (el: HTMLElement) => fireEvent.wheel(el)],
      ["the page scrolling by itself", () => fireEvent.scroll(screen.getByText("No tip here"))],
      ["the pointer leaving the window", () => fireEvent.pointerLeave(document.documentElement)],
      ["the window losing focus", () => fireEvent.blur(window)],
    ])("hides the tooltip on %s", async (_name, hide) => {
      renderHost();
      fireEvent.pointerOver(iconOnly());
      await wait(450);
      expect(screen.getByRole("tooltip")).toBeInTheDocument();

      hide(iconOnly());

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
    it("shows nothing when the pointer leaves the window before the delay is over", async () => {
      renderHost();
      fireEvent.pointerOver(iconOnly());
      await wait(200);

      fireEvent.pointerLeave(document.documentElement);
      await wait(600);

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("hides the tooltip when its element is removed from the page", async () => {
      function Row({ shown }: { shown: boolean }) {
        return (
          <>
            {shown && <button type="button" title="Archive the row" />}
            <TooltipHost />
          </>
        );
      }
      const { rerender } = render(<Row shown />);
      fireEvent.pointerOver(screen.getByRole("button", { name: "Archive the row" }));
      await wait(450);
      expect(screen.getByRole("tooltip")).toBeInTheDocument();

      rerender(<Row shown={false} />);
      await wait(0);

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  describe("keyboard focus", () => {
    // jsdom cannot tell keyboard focus from click focus, so the selector's answer is set.
    const focusVisible = (visible: boolean) => {
      const matches = Element.prototype.matches;
      vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
        return selector === ":focus-visible" ? visible : matches.call(this, selector);
      });
    };

    it("shows the tooltip after the delay when focus is visible", async () => {
      focusVisible(true);
      renderHost();

      act(() => iconOnly().focus());
      await wait(300);
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      await wait(200);

      expect(screen.getByRole("tooltip")).toHaveTextContent("Start the timer");
    });

    it("shows nothing when the element took focus from a click", async () => {
      focusVisible(false);
      renderHost();

      act(() => iconOnly().focus());
      await wait(600);

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  describe("text cut off with an ellipsis", () => {
    const TITLE = "A very long project name that does not fit";

    function ellipsis(element: HTMLElement, scrollWidth: number, clientWidth: number) {
      element.style.textOverflow = "ellipsis";
      Object.defineProperty(element, "scrollWidth", { configurable: true, value: scrollWidth });
      Object.defineProperty(element, "clientWidth", { configurable: true, value: clientWidth });
      return element;
    }

    const hover = async (element: Element) => {
      fireEvent.pointerOver(element);
      await wait(450);
    };

    it("shows its full text as the tooltip", async () => {
      render(
        <>
          <span>{TITLE}</span>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 300, 100));

      expect(screen.getByRole("tooltip")).toHaveTextContent(TITLE);
    });

    it("shows no tooltip when the text fits", async () => {
      render(
        <>
          <span>{TITLE}</span>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 100, 100));

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("is left to an element marked data-reveals, which shows its whole text itself", async () => {
      render(
        <>
          <span data-reveals="">{TITLE}</span>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 300, 100));

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("still shows for the same element without the mark", async () => {
      render(
        <>
          <span data-reveals="">Marked name that does not fit</span>
          <span>{TITLE}</span>
          <TooltipHost />
        </>,
      );
      ellipsis(screen.getByText("Marked name that does not fit"), 300, 100);

      await hover(ellipsis(screen.getByText(TITLE), 300, 100));

      expect(screen.getByRole("tooltip")).toHaveTextContent(TITLE);
    });

    it("takes precedence over a title around it", async () => {
      render(
        <>
          <button type="button" title="Open the project">
            <span>{TITLE}</span>
          </button>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 300, 100));

      expect(screen.getByRole("tooltip")).toHaveTextContent(TITLE);
    });

    it("falls back to the title when the text fits", async () => {
      render(
        <>
          <button type="button" title="Open the project">
            <span>{TITLE}</span>
          </button>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 100, 100));

      expect(screen.getByRole("tooltip")).toHaveTextContent("Open the project");
    });

    it("shows the cut-off text when the pointer is on an element inside it", async () => {
      render(
        <>
          <span>
            <b>Bold</b> {TITLE}
          </span>
          <TooltipHost />
        </>,
      );
      const bold = screen.getByText("Bold");
      ellipsis(bold.parentElement!, 300, 100);

      await hover(bold);

      expect(screen.getByRole("tooltip")).toHaveTextContent(`Bold ${TITLE}`);
    });

    it("ignores a cut-off text more than three levels above the pointer", async () => {
      render(
        <>
          <div>
            <div>
              <div>
                <div>
                  <i>Deep</i>
                </div>
              </div>
            </div>
          </div>
          <TooltipHost />
        </>,
      );
      const deep = screen.getByText("Deep");
      ellipsis(deep.parentElement!.parentElement!.parentElement!.parentElement!, 300, 100);

      await hover(deep);

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  describe("placement", () => {
    it("places the tooltip below the control when there is room", async () => {
      renderHost();
      boxAt(iconOnly(), 10, 30);

      fireEvent.pointerOver(iconOnly());
      await wait(450);

      const tooltip = screen.getByRole("tooltip");
      expect(tooltip).not.toHaveClass("tooltip--above");
      expect(tooltip.style.top).toBe("36px");
    });

    it("places the tooltip above the control when there is no room below", async () => {
      renderHost();
      boxAt(iconOnly(), window.innerHeight - 30, window.innerHeight - 10);

      fireEvent.pointerOver(iconOnly());
      await wait(450);

      expect(screen.getByRole("tooltip")).toHaveClass("tooltip--above");
    });

    describe("near the window's edges", () => {
      const TIP_WIDTH = 100;
      const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");

      beforeEach(() => {
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => TIP_WIDTH });
      });

      afterEach(() => {
        if (original) Object.defineProperty(HTMLElement.prototype, "offsetWidth", original);
        else delete (HTMLElement.prototype as { offsetWidth?: number }).offsetWidth;
      });

      async function tooltipLeftFor(left: number) {
        renderHost();
        boxAt(iconOnly(), 10, 30, left);
        fireEvent.pointerOver(iconOnly());
        await wait(450);
        return parseFloat(screen.getByRole("tooltip").style.left);
      }

      it("keeps a tooltip centered under a control in the middle", async () => {
        expect(await tooltipLeftFor(490)).toBe(500);
      });

      it("moves a tooltip inward so it stays 8px inside the left edge", async () => {
        expect(await tooltipLeftFor(0)).toBe(8 + TIP_WIDTH / 2);
      });

      it("moves a tooltip inward so it stays 8px inside the right edge", async () => {
        expect(await tooltipLeftFor(window.innerWidth - 20)).toBe(window.innerWidth - 8 - TIP_WIDTH / 2);
      });
    });
  });

  describe("command keys", () => {
    function renderCommandButton(id = "sidebar.toggle") {
      render(
        <>
          <button type="button" title="Toggle sidebar" data-command={id} />
          <span>No tip here</span>
          <TooltipHost />
        </>,
      );
      return screen.getByRole("button", { name: "Toggle sidebar" });
    }

    const register = (extra: Partial<PageCommand> = {}) =>
      registerPageCommands([{ id: "sidebar.toggle", title: "Toggle sidebar", run: () => {}, ...extra }]);

    it("ends the tooltip with the key of the command", async () => {
      register({ defaultBinding: "Mod+Ctrl+S" });
      const button = renderCommandButton();

      fireEvent.pointerOver(button);
      await wait(450);

      expect(screen.getByRole("tooltip")).toHaveTextContent("Toggle sidebar (⌃⌘S)");
    });

    it("names the key the user chose after the tooltip showed before", async () => {
      register({ defaultBinding: "Mod+Ctrl+S" });
      const button = renderCommandButton();
      fireEvent.pointerOver(button);
      await wait(450);
      fireEvent.pointerDown(button);
      act(() => setBindingOverrides({ "sidebar.toggle": "Mod+Shift+B" }));
      await wait(700);

      fireEvent.pointerOver(button);
      await wait(450);

      expect(screen.getByRole("tooltip")).toHaveTextContent("Toggle sidebar (⇧⌘B)");
    });

    it("ends the tooltip with the menu key of a command that is no page command", async () => {
      setMenuKeys({ "sidebar.toggle": "CmdOrCtrl+Alt+S" });
      const button = renderCommandButton();

      fireEvent.pointerOver(button);
      await wait(450);

      expect(screen.getByRole("tooltip")).toHaveTextContent("Toggle sidebar (⌥⌘S)");
    });

    it("shows the plain text when the command has no key", async () => {
      register();
      const button = renderCommandButton();

      fireEvent.pointerOver(button);
      await wait(450);

      expect(screen.getByRole("tooltip")).toHaveTextContent(/^Toggle sidebar$/);
    });

    it("shows the plain text when the user removed the key", async () => {
      register({ defaultBinding: "Mod+Ctrl+S" });
      setBindingOverrides({ "sidebar.toggle": null });
      const button = renderCommandButton();

      fireEvent.pointerOver(button);
      await wait(450);

      expect(screen.getByRole("tooltip")).toHaveTextContent(/^Toggle sidebar$/);
    });
  });

  describe("overlay registry", () => {
    it("registers the showing tooltip as a float overlay and removes it when it hides", async () => {
      renderHost();
      expect(openOverlays()).toHaveLength(0);

      fireEvent.pointerOver(iconOnly());
      await wait(450);

      const overlays = openOverlays();
      expect(overlays).toHaveLength(1);
      expect(overlays[0].kind).toBe("float");
      expect(overlays[0].element).toBe(screen.getByRole("tooltip"));

      fireEvent.pointerDown(iconOnly());

      expect(openOverlays()).toHaveLength(0);
    });
  });
});
