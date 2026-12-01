import { useLayoutEffect } from "react";
import { followAppearance, resolveScheme, SYSTEM_ACCENT, type SchemeChoice } from "./theme";

/** Keeps a window's scheme and accent in step with the app's settings and, where the scheme depends on it,
 *  with macOS. Call it in each window's root with the loaded settings' values. */
export function useAppearance(scheme: SchemeChoice = "system", accent: string = SYSTEM_ACCENT): void {
  // By name, so a new object with the same schemes does not restart following.
  const light = resolveScheme(scheme, false);
  const dark = resolveScheme(scheme, true);
  // Before paint: a changed setting never shows one frame of the old palette.
  useLayoutEffect(() => followAppearance({ light, dark }, accent), [light, dark, accent]);
}
