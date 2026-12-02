import { textsOf } from "../texts";
import { Switch } from "./blocks";

export interface LaunchAtLoginTexts {
  label: string;
  /** What launching at login does, with the app's name. */
  description: (app: string) => string;
}

const TEXTS: LaunchAtLoginTexts = {
  label: "Launch at login",
  description: (app) => `Starts ${app} in the menu bar when you log in, without opening the window.`,
};

export interface LaunchAtLoginRowProps {
  /** Named in the description. */
  appName: string;
  /** Whether the login item is installed now, which the app asks macOS, not its stored setting. */
  checked: boolean;
  onChange: (on: boolean) => void;
  /** `launch-at-login` without it. */
  anchor?: string;
  disabled?: boolean;
  texts?: Partial<LaunchAtLoginTexts>;
}

/** The switch that starts a menu bar app at login. */
export function LaunchAtLoginRow({ appName, checked, onChange, anchor = "launch-at-login", disabled, texts }: LaunchAtLoginRowProps) {
  const text = textsOf(TEXTS, texts);
  return <Switch label={text.label} description={text.description(appName)} anchor={anchor} checked={checked} disabled={disabled} onChange={onChange} />;
}
