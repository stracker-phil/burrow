import { useLayoutEffect } from "react";
import { followAppearance, rememberAppearance, rememberedAppearance, resolveScheme, SYSTEM_ACCENT, type SchemeChoice } from "./theme";

/** Keeps a window's scheme and accent in step with the app's settings and, where the scheme depends on it,
 *  with macOS. Call it in each window's root with the loaded settings' values. While `scheme` is undefined
 *  (the settings are loading) it keeps the look the last window remembered; a loaded `scheme` is remembered
 *  for the next window's first paint (`applyRememberedAppearance`). */
export function useAppearance(scheme?: SchemeChoice, accent?: string): void {
  const loaded = scheme !== undefined;
  const remembered = loaded ? null : rememberedAppearance();
  const choice = scheme ?? remembered?.scheme ?? "system";
  const shownAccent = accent ?? remembered?.accent ?? SYSTEM_ACCENT;
  // By name, so a new object with the same schemes does not restart following.
  const light = resolveScheme(choice, false);
  const dark = resolveScheme(choice, true);
  // Before paint: a changed setting never shows one frame of the old palette.
  useLayoutEffect(() => followAppearance({ light, dark }, shownAccent), [light, dark, shownAccent]);
  useLayoutEffect(() => {
    if (loaded) rememberAppearance({ light, dark }, shownAccent);
  }, [loaded, light, dark, shownAccent]);
}
