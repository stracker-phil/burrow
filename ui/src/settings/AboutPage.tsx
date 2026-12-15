import type { ReactNode } from "react";
import { textsOf } from "../texts";
import { Group, Row } from "./blocks";

export interface AboutTexts {
  version: string;
  data: string;
  showDataFolder: string;
  logs: string;
  openLogFolder: string;
  /** What the log folder holds, with the app's name. */
  logsDescription: (app: string) => string;
}

const TEXTS: AboutTexts = {
  version: "Version",
  data: "Data",
  showDataFolder: "Show Data Folder",
  logs: "Logs",
  openLogFolder: "Open Log Folder",
  logsDescription: (app) => `What ${app} did and what went wrong, for a bug report.`,
};

export interface AboutPageProps {
  /** The app's name as shown. */
  name: string;
  /** Empty while it loads. */
  version: string;
  /** The app's icon, drawn above the name. */
  icon?: ReactNode;
  /** More rows of the group, after Version: `DataFolderRow`, `LogFolderRow`, the app's own. */
  children?: ReactNode;
  texts?: Partial<AboutTexts>;
}

/** Settings → About: the app's icon and name, then one group with the version (anchor `about-version`) and
 *  the rows the app adds. */
export function AboutPage({ name, version, icon, children, texts }: AboutPageProps) {
  const text = textsOf(TEXTS, texts);
  return (
    <>
      <div className="settings-about">
        {icon !== undefined && (
          <span className="settings-about__icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <span className="settings-about__name">{name}</span>
      </div>
      <Group>
        <Row label={text.version} anchor="about-version">
          <span className="settings-value">{version}</span>
        </Row>
        {children}
      </Group>
    </>
  );
}

export interface DataFolderRowProps {
  /** Shows the folder with the app's data in the Finder. */
  onShow: () => void;
  /** What the folder holds. */
  description?: ReactNode;
  /** `about-data` without it. */
  anchor?: string;
  texts?: Partial<AboutTexts>;
}

/** The row that shows the app's data folder, for About or Privacy. */
export function DataFolderRow({ onShow, description, anchor = "about-data", texts }: DataFolderRowProps) {
  const text = textsOf(TEXTS, texts);
  return (
    <Row label={text.data} description={description} anchor={anchor}>
      <button type="button" className="btn" onClick={onShow}>
        {text.showDataFolder}
      </button>
    </Row>
  );
}

export interface LogFolderRowProps {
  /** Named in the description. */
  appName: string;
  onOpen: () => void;
  /** In place of the description that names the app (the folder's path). */
  description?: ReactNode;
  /** `about-logs` without it. */
  anchor?: string;
  texts?: Partial<AboutTexts>;
}

/** The row that opens the app's log folder. */
export function LogFolderRow({ appName, onOpen, description, anchor = "about-logs", texts }: LogFolderRowProps) {
  const text = textsOf(TEXTS, texts);
  return (
    <Row label={text.logs} description={description ?? text.logsDescription(appName)} anchor={anchor}>
      <button type="button" className="btn" onClick={onOpen}>
        {text.openLogFolder}
      </button>
    </Row>
  );
}
