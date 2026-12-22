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

/** The look a window applied from the app's settings, kept for the next window's first paint. */
export interface RememberedAppearance {
  scheme: SchemePerMode;
  accent: string;
}

/** localStorage is per app (one origin per app) and synchronous, so a new window reads it before its first
 *  paint, long before the settings arrive over IPC. */
const REMEMBERED_KEY = "burrow.appearance";

/** Keeps a scheme setting and accent for the next window's first paint; `useAppearance` calls it with the
 *  loaded settings. */
export function rememberAppearance(scheme: SchemeChoice, accent: string = SYSTEM_ACCENT): void {
  const look: RememberedAppearance = { scheme: perMode(scheme), accent };
  try {
    localStorage.setItem(REMEMBERED_KEY, JSON.stringify(look));
  } catch {
    // No storage (a locked-down webview): the next window paints the defaults first, as without it.
  }
}

const isName = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The look `rememberAppearance` kept, or null when there is none or it does not read. */
export function rememberedAppearance(): RememberedAppearance | null {
  try {
    const look = JSON.parse(localStorage.getItem(REMEMBERED_KEY) ?? "null") as Partial<RememberedAppearance> | null;
    if (!look || !isName(look.scheme?.light) || !isName(look.scheme?.dark) || !isName(look.accent)) return null;
    return { scheme: { light: look.scheme.light, dark: look.scheme.dark }, accent: look.accent };
  } catch {
    return null;
  }
}

/** Applies the look the last window remembered, else the given defaults: in a window's entry file before the
 *  first render, so a window opened with a stored Dark scheme or a purple accent never paints the defaults
 *  first. */
export function applyRememberedAppearance(scheme: SchemeChoice = "system", accent: string = SYSTEM_ACCENT): void {
  const remembered = rememberedAppearance();
  applyAppearance(remembered?.scheme ?? scheme, remembered?.accent ?? accent);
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
