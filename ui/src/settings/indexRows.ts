import type { SettingsRow } from "./pages";

export interface IndexRowTexts {
  version: string;
  data: string;
  logs: string;
  launchAtLogin: string;
}

const TEXTS: IndexRowTexts = { version: "Version", data: "Data", logs: "Logs", launchAtLogin: "Launch at login" };

/** The search rows of Burrow's own Settings rows, by their default anchors, so an app's `pages` list them
 *  without retyping them: `about` for `AboutPage` with `DataFolderRow` and `LogFolderRow`, `launchAtLogin` for
 *  `LaunchAtLoginRow`. Pass the same `texts` as the rows, so `settingsIndexProblems` finds them alike. */
export function settingsIndexRows(texts?: Partial<IndexRowTexts>): { about: SettingsRow[]; launchAtLogin: SettingsRow[] } {
  const text = { ...TEXTS, ...texts };
  return {
    about: [
      { id: "about-version", title: text.version, keywords: ["release", "build"] },
      { id: "about-data", title: text.data, keywords: ["data folder", "settings", "files"] },
      { id: "about-logs", title: text.logs, keywords: ["log folder", "bug report"] },
    ],
    launchAtLogin: [{ id: "launch-at-login", title: text.launchAtLogin, keywords: ["startup", "login item"] }],
  };
}
