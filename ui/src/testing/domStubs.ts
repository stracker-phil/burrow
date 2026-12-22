import { vi } from "vitest";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** What jsdom lacks and the package's components use, for an app's test setup: `ResizeObserver`,
 *  `matchMedia` (never matching), `scrollIntoView`, a clipboard whose `writeText` is a resolving `vi.fn`, and
 *  `navigator.platform` as a Mac's, so `Mod` is ⌘. A stub the environment already has stays. */
export function installDomStubs() {
  globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
  if (typeof window === "undefined") return;
  const lacks = (target: object, name: string) => typeof (target as Record<string, unknown>)[name] !== "function";
  if (lacks(window, "matchMedia")) window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
  if (lacks(Element.prototype, "scrollIntoView")) Element.prototype.scrollIntoView = () => {};
  if (!navigator.clipboard) {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
  }
  Object.defineProperty(navigator, "platform", { configurable: true, value: "MacIntel" });
}
