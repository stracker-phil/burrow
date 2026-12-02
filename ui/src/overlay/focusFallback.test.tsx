import { act, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeMenu, MenuHost, Modal, openMenu, Palette, Popover, resetFocusFallback, resetOverlays, setFocusFallback } from "../index";

const added: HTMLElement[] = [];

/** A button outside React's tree, focused; the thing an overlay was opened from. */
function outsideButton(text: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = text;
  document.body.append(button);
  added.push(button);
  button.focus();
  return button;
}

afterEach(() => {
  act(() => {
    closeMenu();
    resetOverlays();
  });
  resetFocusFallback();
  for (const element of added.splice(0)) element.remove();
});

interface Case {
  name: string;
  /** Mounts the overlay; `anchor` is the opener for the overlay that takes it as a prop. */
  mount: (anchor: HTMLElement | null) => { close: () => void };
}

const modal: Case = {
  name: "a Modal",
  mount: () => {
    const view = render(
      <Modal label="Rename list" onClose={() => {}}>
        <button type="button">Save</button>
      </Modal>,
    );
    return { close: () => view.unmount() };
  },
};

const popover: Case = {
  name: "a Popover",
  mount: (anchor) => {
    const ref = createRef<HTMLElement>();
    ref.current = anchor;
    const view = render(
      <Popover label="Filters" anchor={ref} onClose={() => {}}>
        <button type="button">Apply</button>
      </Popover>,
    );
    return { close: () => view.unmount() };
  },
};

const palette: Case = {
  name: "a sheet Palette",
  mount: () => {
    const view = render(<Palette query="" sections={[]} onQueryChange={() => {}} onRun={() => {}} onClose={() => {}} />);
    return { close: () => view.unmount() };
  },
};

const menu: Case = {
  name: "a menu",
  mount: () => {
    const view = render(<MenuHost />);
    act(() => openMenu([{ text: "Archive" }, { text: "Delete" }], { x: 20, y: 30 }, "Actions"));
    return {
      close: () => {
        act(() => closeMenu());
        view.unmount();
      },
    };
  },
};

const cases: Case[] = [modal, popover, palette, menu];

/** What an app sees: `close` ends the overlay, and the fallback is told only when nothing else has the focus. */
describe.each(cases)("focus fallback of $name", ({ mount }) => {
  it("is called when the opener is no longer in the document", () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    const opener = outsideButton("Delete row");
    const { close } = mount(opener);

    opener.remove();
    close();

    expect(fallback).toHaveBeenCalled();
  });

  it("is not called while the opener is still in the document, which gets the focus back", () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    const opener = outsideButton("Open filters");
    const { close } = mount(opener);

    close();

    expect(fallback).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();
  });

  it("is not called when something else already has the focus", () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    const opener = outsideButton("Delete row");
    const { close } = mount(opener);
    const other = outsideButton("Search");

    opener.remove();
    close();

    expect(fallback).not.toHaveBeenCalled();
    expect(other).toHaveFocus();
  });

  it("is not called after resetFocusFallback", () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    resetFocusFallback();
    const opener = outsideButton("Delete row");
    const { close } = mount(opener);

    opener.remove();
    close();

    expect(fallback).not.toHaveBeenCalled();
  });

  it("is not called after it was taken away with null", () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    setFocusFallback(null);
    const opener = outsideButton("Delete row");
    const { close } = mount(opener);

    opener.remove();
    close();

    expect(fallback).not.toHaveBeenCalled();
  });
});

describe("focus fallback without an opener", () => {
  it("is called when a Popover's anchor was never set", () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    const { close } = popover.mount(null);

    close();

    expect(fallback).toHaveBeenCalled();
  });

  it("is called when a menu opened at a point with nothing focused closes", () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    (document.activeElement as HTMLElement | null)?.blur();
    const { close } = menu.mount(null);

    close();

    expect(fallback).toHaveBeenCalled();
  });
});

describe.each([modal, palette])("focus fallback of $name opened with nothing focused", ({ mount }) => {
  it("is called when it closes, since the body is no opener", () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    const { close } = mount(null);

    close();

    expect(fallback).toHaveBeenCalled();
  });
});

describe("setFocusFallback", () => {
  it("replaces the fallback it was given before", () => {
    const first = vi.fn();
    const second = vi.fn();
    setFocusFallback(first);
    setFocusFallback(second);
    const opener = outsideButton("Delete row");
    const { close } = modal.mount(opener);

    opener.remove();
    close();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalled();
  });
});
