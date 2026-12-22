import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rememberAppearance, rememberedAppearance, useAppearance, type SchemeChoice } from "../index";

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

function Harness({ scheme, accent }: { scheme?: SchemeChoice; accent?: string }) {
  useAppearance(scheme, accent);
  return null;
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

describe("useAppearance", () => {
  it("applies dark and the system accent by default under system dark", () => {
    dark = true;
    render(<Harness />);
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("system");
  });

  it("updates the scheme and the accent when the settings change", () => {
    const { rerender } = render(<Harness scheme="light" accent="teal" />);
    expect(root.dataset.scheme).toBe("light");
    expect(root.dataset.accent).toBe("teal");
    rerender(<Harness scheme="dark" accent="gold" />);
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("gold");
  });

  it("follows the system mode on system", () => {
    render(<Harness scheme="system" />);
    expect(root.dataset.scheme).toBe("light");
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("dark");
  });

  it("keeps following when rerendered with a new object holding the same names", () => {
    const { rerender } = render(<Harness scheme={{ light: "default", dark: "midnight" }} />);
    rerender(<Harness scheme={{ light: "default", dark: "midnight" }} />);
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("midnight");
    setSystemDark(false);
    expect(root.dataset.scheme).toBe("default");
  });

  it("stops altering the root element after unmount", () => {
    const { unmount } = render(<Harness scheme="system" />);
    unmount();
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("light");
  });

  it("switches from system to a fixed light scheme and keeps it on a system change", () => {
    dark = true;
    const { rerender } = render(<Harness scheme="system" />);
    expect(root.dataset.scheme).toBe("dark");
    rerender(<Harness scheme="light" />);
    expect(root.dataset.scheme).toBe("light");
    setSystemDark(false);
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("light");
  });

  describe("the remembered look", () => {
    it("remembers the loaded settings for the next window", () => {
      render(<Harness scheme="dark" accent="purple" />);

      expect(rememberedAppearance()).toEqual({ scheme: { light: "dark", dark: "dark" }, accent: "purple" });
    });

    it("keeps the remembered look while the settings load", () => {
      rememberAppearance("dark", "purple");

      render(<Harness />);

      expect(root.dataset.scheme).toBe("dark");
      expect(root.dataset.accent).toBe("purple");
    });

    it("does not overwrite the remembered look while the settings load", () => {
      rememberAppearance("dark", "purple");

      render(<Harness />);

      expect(rememberedAppearance()).toEqual({ scheme: { light: "dark", dark: "dark" }, accent: "purple" });
    });

    it("takes the loaded settings over the remembered look", () => {
      rememberAppearance("dark", "purple");
      const { rerender } = render(<Harness />);

      rerender(<Harness scheme="light" accent="teal" />);

      expect(root.dataset.scheme).toBe("light");
      expect(root.dataset.accent).toBe("teal");
    });
  });
});
