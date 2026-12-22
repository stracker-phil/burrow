import { useLayoutEffect, useSyncExternalStore } from "react";
import { applyTextSize, systemIsDark, type SchemeChoice, type TextSize } from "./theme";
import { useAppearance } from "./useAppearance";

/** What a window's look holds; each part undefined while the settings load. */
export interface Look {
  scheme?: SchemeChoice;
  accent?: string;
  /** The chosen step's sizes (one of `TEXT_SIZES`); the stylesheet's sizes until it is given. */
  textSize?: TextSize | null;
}

/** Keeps a window's scheme, accent and text size in step with the settings and macOS, before paint: the one
 *  call in a window root (`useAppearance` plus `applyTextSize`). */
export function useLook({ scheme, accent, textSize }: Look): void {
  useAppearance(scheme, accent);
  // By value, so a new object with the same sizes applies nothing.
  const ui = textSize?.ui;
  const data = textSize?.data;
  useLayoutEffect(() => {
    if (ui !== undefined && data !== undefined) applyTextSize({ ui, data });
  }, [ui, data]);
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia?.(DARK_QUERY);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

/** Whether macOS is in Dark Mode, re-rendering when it switches: for code that cannot read the palette's
 *  tokens (an editor's light or dark base, a chart). */
export function useSystemDark(): boolean {
  return useSyncExternalStore(subscribe, systemIsDark);
}
