import type { PageCommand } from "../commands/registry";
import { focusSettingsSearch } from "./searchFocus";

export interface SettingsWindowCommandTexts {
  search: string;
  close: string;
}

export interface SettingsWindowCommandOptions {
  /** Closes or hides the Settings window, as the app does it. */
  close: () => void | Promise<void>;
  /** The scope that is active only in the Settings window, for an app whose windows register every command. */
  scope?: string;
  texts?: Partial<SettingsWindowCommandTexts>;
}

const DEFAULT_TEXTS: SettingsWindowCommandTexts = { search: "Search Settings", close: "Close Settings" };

/** The Settings window's own keys: ⌘F focuses its search, Escape closes it. Escape stays with a focused text
 *  field, an open sheet or menu first. */
export function settingsWindowCommands({ close, scope, texts }: SettingsWindowCommandOptions): PageCommand[] {
  const t = { ...DEFAULT_TEXTS, ...texts };
  return [
    { id: "settings.search", title: t.search, scope, defaultBinding: "Mod+F", run: () => void focusSettingsSearch() },
    { id: "settings.close", title: t.close, scope, defaultBinding: "Escape", skipInText: true, run: close },
  ];
}
