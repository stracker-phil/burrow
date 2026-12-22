import { useState } from "react";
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
  /** Whether the login item is installed now, which the app asks macOS, not its stored setting; `undefined`
   *  while that answer is out (shown off). */
  checked: boolean | undefined;
  /** Switches the login item. A promise keeps the switch at the asked state until it settles, then at the
   *  state it resolves to (what macOS reports), or where it was for `null` or a rejection; the app reports
   *  its error itself. */
  onChange: (on: boolean) => void | Promise<boolean | null | void>;
  /** `launch-at-login` without it. */
  anchor?: string;
  disabled?: boolean;
  texts?: Partial<LaunchAtLoginTexts>;
}

/** What the row shows instead of `checked`, until `checked` changes. */
interface Shown {
  for: boolean | undefined;
  value: boolean;
}

/** The switch that starts a menu bar app at login. */
export function LaunchAtLoginRow({ appName, checked, onChange, anchor = "launch-at-login", disabled, texts }: LaunchAtLoginRowProps) {
  const text = textsOf(TEXTS, texts);
  const [shown, setShown] = useState<Shown | null>(null);
  // A new answer from macOS replaces what the row showed.
  if (shown && shown.for !== checked) setShown(null);
  const current = shown && shown.for === checked ? shown.value : (checked ?? false);
  const change = (on: boolean) => {
    const result = onChange(on);
    if (!result) return;
    const before = current;
    setShown({ for: checked, value: on });
    result.then(
      (now) => setShown({ for: checked, value: typeof now === "boolean" ? now : before }),
      () => setShown({ for: checked, value: before }),
    );
  };
  return <Switch label={text.label} description={text.description(appName)} anchor={anchor} checked={current} disabled={disabled} onChange={change} />;
}
