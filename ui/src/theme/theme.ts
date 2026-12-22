/** The Appearance setting with one palette per mode: Automatic follows macOS, Light and Dark are fixed. */
export type Appearance = "system" | "light" | "dark";

/** A scheme per macOS mode, by the names the app's palettes key on. */
export interface SchemePerMode {
  light: string;
  dark: string;
}

/** What an app stores as its scheme setting: one of the two appearance options of the family. */
export type SchemeChoice = Appearance | SchemePerMode;

/** The accent that follows the macOS accent color: no hue of the app's palette overrides it. */
export const SYSTEM_ACCENT = "system";

/** The two sizes a text size setting scales, in px. */
export interface TextSize {
  ui: number;
  data: number;
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

// Asked on every call: a window may run without matchMedia (tests), and a test may install it late.
const darkQuery = () => window.matchMedia?.(DARK_QUERY) ?? null;

/** Whether macOS is in Dark Mode now, for resolving a scheme outside React. */
export function systemIsDark(): boolean {
  return darkQuery()?.matches ?? false;
}

function perMode(choice: SchemeChoice): SchemePerMode {
  if (choice === "system") return { light: "light", dark: "dark" };
  if (typeof choice === "string") return { light: choice, dark: choice };
  return choice;
}

/** The scheme name that applies in the given macOS mode, so previews and non-CSS code agree with `<html>`. */
export function resolveScheme(choice: Appearance, systemDark: boolean): "light" | "dark";
export function resolveScheme(choice: SchemeChoice, systemDark: boolean): string;
export function resolveScheme(choice: SchemeChoice, systemDark: boolean): string {
  const schemes = perMode(choice);
  return systemDark ? schemes.dark : schemes.light;
}

/** Puts a resolved scheme and accent on `<html>` (`data-scheme`, `data-accent`) for the app's palettes.
 *  WebKit leaves a transitioning color stale when only an inherited custom property changes, so
 *  transitions are off (`data-restyling`) until the next frame. */
export function applyLook(scheme: string, accent: string = SYSTEM_ACCENT): void {
  const root = document.documentElement;
  if (root.dataset.scheme === scheme && root.dataset.accent === accent) return;
  root.setAttribute("data-restyling", "");
  root.dataset.scheme = scheme;
  root.dataset.accent = accent;
  // Restyles now, while nothing transitions.
  void root.offsetHeight;
  requestAnimationFrame(() => root.removeAttribute("data-restyling"));
}

/** Applies a scheme setting for the current macOS mode. Call it before the first render (with the app's
 *  defaults, until the settings load) so the window never paints without or with the wrong palette. */
export function applyAppearance(scheme: SchemeChoice = "system", accent: string = SYSTEM_ACCENT): void {
  applyLook(resolveScheme(scheme, systemIsDark()), accent);
}

/** Applies a scheme setting now and again whenever macOS switches mode; returns the function that stops
 *  following. For windows without React, or before it mounts. */
export function followAppearance(scheme: SchemeChoice = "system", accent: string = SYSTEM_ACCENT): () => void {
  const media = darkQuery();
  const apply = () => applyLook(resolveScheme(scheme, media?.matches ?? false), accent);
  apply();
  if (!media) return () => {};
  media.addEventListener("change", apply);
  return () => media.removeEventListener("change", apply);
}

/** Sets the sizes of a text size setting on `<html>` (`--ui-font-size`, `--data-font-size`), which rem
 *  metrics scale with. */
export function applyTextSize({ ui, data }: TextSize): void {
  const { style } = document.documentElement;
  style.setProperty("--ui-font-size", `${ui}px`);
  style.setProperty("--data-font-size", `${data}px`);
}
