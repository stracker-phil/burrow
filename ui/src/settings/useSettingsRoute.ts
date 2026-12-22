import { useCallback, useEffect, useMemo, useState } from "react";
import { unlisten } from "../hooks/useListen";
import { useRecordedView } from "../usage/usage";
import { resolveSettingsTarget, type SettingsPage } from "./pages";
import type { SettingsReveal } from "./SettingsWindow";

export interface SettingsRouteOptions {
  /** The page or row id the window opens at; the `?page=` of the window's URL by default, as
   *  `burrow_tauri::settings_window` opens it. */
  initial?: string;
  /** Subscribes to Rust's "open Settings at" event (`open_settings`), resolving to the stop function. */
  listen?: (open: (id: string) => void) => Promise<() => void>;
  /** Records the page shown in the usage log as `settings/<page>`; true by default. */
  record?: boolean;
}

export interface SettingsRoute {
  page: string;
  onPageChange: (page: string) => void;
  reveal: SettingsReveal | undefined;
  /** Opens a page or row id, as the event does: a row's page scrolled to it, again on every ask. */
  open: (id: string) => void;
}

const fromUrl = () => new URLSearchParams(window.location.search).get("page") ?? undefined;

/** The Settings window's page and reveal, for `SettingsWindow`'s `page`, `onPageChange` and `reveal`: it opens
 *  at `?page=`, follows each "open at" request (a page, or a row on its page, revealed again on every ask, also
 *  for a row whose page only lists it once its data arrived) and the owner's own picks, which drop the reveal. */
export function useSettingsRoute(pages: readonly SettingsPage[], { initial, listen, record = true }: SettingsRouteOptions = {}): SettingsRoute {
  const [request, setRequest] = useState<{ id?: string }>(() => ({ id: initial ?? fromUrl() }));
  const [picked, setPicked] = useState<string | null>(null);
  const open = useCallback((id: string) => {
    setRequest({ id });
    setPicked(null);
  }, []);
  useEffect(() => {
    if (!listen) return;
    const subscription = listen(open);
    subscription.catch(() => {});
    return () => unlisten(subscription);
  }, [listen, open]);
  const target = resolveSettingsTarget(pages, request.id);
  const row = target?.row;
  // A new object per request: asking for the same row again reveals it again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reveal = useMemo(() => (row ? { row } : undefined), [request, row]);
  const page = picked ?? target?.page ?? "";
  useRecordedView(record && page ? `settings/${page.split("/")[0]}` : null);
  return { page, onPageChange: setPicked, reveal: picked === null ? reveal : undefined, open };
}
