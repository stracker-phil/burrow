import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyAppearance,
  applyLook,
  applyRememberedAppearance,
  applyTextSize,
  followAppearance,
  rememberAppearance,
  rememberedAppearance,
  resolveScheme,
  SYSTEM_ACCENT,
  systemIsDark,
} from "../index";

type Listener = () => void;

const root = document.documentElement;
const originalMatchMedia = window.matchMedia;
const originalRaf = window.requestAnimationFrame;

let frames: Array<() => void> = [];
let dark = false;
let listeners = new Set<Listener>();

function installMatchMedia() {
  window.matchMedia = (() => ({
    get matches() {
      return dark;
    },
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
}

function removeMatchMedia() {
  (window as { matchMedia?: unknown }).matchMedia = undefined;
}

function setSystemDark(value: boolean) {
  dark = value;
  for (const listener of [...listeners]) listener();
}

function nextFrame() {
  const pending = frames;
  frames = [];
  for (const frame of pending) frame();
}

beforeEach(() => {
  dark = false;
  listeners = new Set();
  frames = [];
  installMatchMedia();
  window.requestAnimationFrame = ((callback: () => void) => {
    frames.push(callback);
    return frames.length;
  }) as unknown as typeof window.requestAnimationFrame;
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

describe("resolveScheme", () => {
  it.each([
    ["system", true, "dark"],
    ["system", false, "light"],
    ["light", true, "light"],
    ["dark", false, "dark"],
  ] as const)("resolves %s with system dark %s to %s", (choice, systemDark, expected) => {
    expect(resolveScheme(choice, systemDark)).toBe(expected);
  });

  it("picks the name for the current mode from a scheme per mode", () => {
    const choice = { light: "default", dark: "midnight" };
    expect(resolveScheme(choice, false)).toBe("default");
    expect(resolveScheme(choice, true)).toBe("midnight");
  });
});

describe("systemIsDark", () => {
  it("follows what the media query reports", () => {
    expect(systemIsDark()).toBe(false);
    dark = true;
    expect(systemIsDark()).toBe(true);
  });

  it("is false when the window has no matchMedia", () => {
    removeMatchMedia();
    expect(systemIsDark()).toBe(false);
  });
});

describe("applyLook", () => {
  it("sets the scheme and the accent on the root element", () => {
    applyLook("dark", "teal");
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("teal");
  });

  it("uses the system accent when none is given", () => {
    applyLook("light");
    expect(root.dataset.accent).toBe(SYSTEM_ACCENT);
    expect(root.dataset.accent).toBe("system");
  });

  it("turns transitions off after a change until the next animation frame", () => {
    applyLook("dark", "teal");
    expect(root.hasAttribute("data-restyling")).toBe(true);
    nextFrame();
    expect(root.hasAttribute("data-restyling")).toBe(false);
  });

  it("leaves transitions alone when the values are already applied", () => {
    applyLook("dark", "teal");
    nextFrame();
    applyLook("dark", "teal");
    expect(root.hasAttribute("data-restyling")).toBe(false);
  });

  it("restyles when only the accent changes", () => {
    applyLook("dark", "teal");
    nextFrame();
    applyLook("dark", "gold");
    expect(root.hasAttribute("data-restyling")).toBe(true);
    expect(root.dataset.accent).toBe("gold");
    expect(root.dataset.scheme).toBe("dark");
  });

  it("restyles when only the scheme changes", () => {
    applyLook("dark", "teal");
    nextFrame();
    applyLook("light", "teal");
    expect(root.hasAttribute("data-restyling")).toBe(true);
    expect(root.dataset.scheme).toBe("light");
    expect(root.dataset.accent).toBe("teal");
  });
});

describe("applyAppearance", () => {
  it("follows system dark by default", () => {
    dark = true;
    applyAppearance();
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("system");
  });

  it("follows system light by default", () => {
    applyAppearance();
    expect(root.dataset.scheme).toBe("light");
  });

  it("keeps a fixed light scheme under system dark", () => {
    dark = true;
    applyAppearance("light");
    expect(root.dataset.scheme).toBe("light");
  });

  it("applies the name for the current mode and the accent", () => {
    applyAppearance({ light: "default", dark: "dark" }, "gold");
    expect(root.dataset.scheme).toBe("default");
    expect(root.dataset.accent).toBe("gold");
  });

  it("falls back to light without matchMedia", () => {
    removeMatchMedia();
    expect(() => applyAppearance()).not.toThrow();
    expect(root.dataset.scheme).toBe("light");
  });
});

describe("remembered appearance", () => {
  it("is null while nothing was remembered", () => {
    expect(rememberedAppearance()).toBeNull();
  });

  it("gives back a remembered setting with a scheme per mode", () => {
    rememberAppearance("dark", "purple");

    expect(rememberedAppearance()).toEqual({ scheme: { light: "dark", dark: "dark" }, accent: "purple" });
  });

  it("applies the remembered look before the settings arrive", () => {
    rememberAppearance({ light: "paper", dark: "midnight" }, "teal");
    dark = true;

    applyRememberedAppearance();

    expect(root.dataset.scheme).toBe("midnight");
    expect(root.dataset.accent).toBe("teal");
  });

  it("resolves a remembered Automatic by the current macOS mode", () => {
    rememberAppearance("system");
    dark = true;

    applyRememberedAppearance();

    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe(SYSTEM_ACCENT);
  });

  it("applies the given defaults while nothing was remembered", () => {
    applyRememberedAppearance({ light: "paper", dark: "midnight" }, "gold");

    expect(root.dataset.scheme).toBe("paper");
    expect(root.dataset.accent).toBe("gold");
  });

  it.each(["not json", JSON.stringify({ scheme: "dark" }), JSON.stringify({ scheme: { light: "", dark: "x" }, accent: "a" })])(
    "ignores a stored value that does not read (%s)",
    (stored) => {
      localStorage.setItem("burrow.appearance", stored);

      applyRememberedAppearance();

      expect(rememberedAppearance()).toBeNull();
      expect(root.dataset.scheme).toBe("light");
    },
  );
});

describe("followAppearance", () => {
  it("applies at once", () => {
    dark = true;
    const stop = followAppearance();
    expect(root.dataset.scheme).toBe("dark");
    stop();
  });

  it("switches with the system mode on system", () => {
    const stop = followAppearance("system");
    expect(root.dataset.scheme).toBe("light");
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("dark");
    setSystemDark(false);
    expect(root.dataset.scheme).toBe("light");
    stop();
  });

  it("switches between the two names of a scheme per mode", () => {
    const stop = followAppearance({ light: "default", dark: "midnight" });
    expect(root.dataset.scheme).toBe("default");
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("midnight");
    setSystemDark(false);
    expect(root.dataset.scheme).toBe("default");
    stop();
  });

  it("stays light on a fixed light scheme when the system changes", () => {
    const stop = followAppearance("light");
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("light");
    stop();
  });

  it("keeps the accent across a mode change", () => {
    const stop = followAppearance("system", "teal");
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("teal");
    stop();
  });

  it("stops altering the root element after the stop function, keeping the attributes", () => {
    const stop = followAppearance("system", "teal");
    stop();
    setSystemDark(true);
    expect(root.dataset.scheme).toBe("light");
    expect(root.dataset.accent).toBe("teal");
  });

  it("applies once without matchMedia and returns a callable stop function", () => {
    removeMatchMedia();
    const stop = followAppearance();
    expect(root.dataset.scheme).toBe("light");
    expect(() => stop()).not.toThrow();
  });
});

describe("applyTextSize", () => {
  it("sets both font sizes in px on the root element", () => {
    applyTextSize({ ui: 15, data: 14 });
    expect(root.style.getPropertyValue("--ui-font-size")).toBe("15px");
    expect(root.style.getPropertyValue("--data-font-size")).toBe("14px");
  });

  it("replaces both sizes on a second call", () => {
    applyTextSize({ ui: 15, data: 14 });
    applyTextSize({ ui: 17, data: 16 });
    expect(root.style.getPropertyValue("--ui-font-size")).toBe("17px");
    expect(root.style.getPropertyValue("--data-font-size")).toBe("16px");
  });
});
