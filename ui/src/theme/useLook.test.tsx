import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TEXT_SIZES, useLook, useSystemDark, type Look } from "../index";

type Listener = () => void;

const root = document.documentElement;
const originalMatchMedia = window.matchMedia;
const originalRaf = window.requestAnimationFrame;

let dark = false;
let listeners = new Set<Listener>();

function setSystemDark(value: boolean) {
  dark = value;
  act(() => {
    for (const listener of [...listeners]) listener();
  });
}

beforeEach(() => {
  dark = false;
  listeners = new Set();
  window.matchMedia = (() => ({
    get matches() {
      return dark;
    },
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
  window.requestAnimationFrame = () => 0;
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  window.requestAnimationFrame = originalRaf;
  delete root.dataset.scheme;
  delete root.dataset.accent;
  root.removeAttribute("data-restyling");
  root.removeAttribute("style");
  localStorage.clear();
});

function Window(look: Look) {
  useLook(look);
  return null;
}

const [small, medium, large] = TEXT_SIZES;
const uiSize = () => root.style.getPropertyValue("--ui-font-size");

describe("useLook", () => {
  it("applies the scheme for the macOS mode, the accent and the text size", () => {
    dark = true;
    render(<Window scheme={{ light: "paper", dark: "night" }} accent="teal" textSize={large} />);
    expect(root.dataset.scheme).toBe("night");
    expect(root.dataset.accent).toBe("teal");
    expect(uiSize()).toBe("15px");
    expect(root.style.getPropertyValue("--data-font-size")).toBe("14px");
  });

  it("follows the settings as they change", () => {
    const { rerender } = render(<Window scheme="light" accent="teal" textSize={small} />);
    rerender(<Window scheme="dark" accent="red" textSize={medium} />);
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("red");
    expect(uiSize()).toBe("13px");
  });

  it("follows macOS switching mode", () => {
    render(<Window scheme={{ light: "paper", dark: "night" }} />);
    expect(root.dataset.scheme).toBe("paper");
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("night");
  });

  it("leaves the stylesheet's text size until one is given", () => {
    const { rerender } = render(<Window />);
    expect(uiSize()).toBe("");
    rerender(<Window textSize={small} />);
    expect(uiSize()).toBe("12px");
  });
});

function Mode() {
  return <output aria-label="Mode">{useSystemDark() ? "dark" : "light"}</output>;
}

describe("useSystemDark", () => {
  it("says whether macOS is dark and re-renders when it switches", () => {
    render(<Mode />);
    expect(screen.getByRole("status", { name: "Mode" })).toHaveTextContent("light");
    setSystemDark(true);
    expect(screen.getByRole("status", { name: "Mode" })).toHaveTextContent("dark");
  });
});
