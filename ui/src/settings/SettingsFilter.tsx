import { SearchField } from "../search/SearchField";

export interface SettingsFilterProps {
  value: string;
  onChange: (value: string) => void;
  /** The field's accessible name. */
  label: string;
  placeholder?: string;
}

/** A filter field at the top of a long Settings page (shortcuts, accounts, rules): a `SearchField` at the
 *  Settings window's control height. What it narrows is the page's. */
export function SettingsFilter({ value, onChange, label, placeholder }: SettingsFilterProps) {
  return <SearchField className="settings-filter" value={value} onChange={onChange} label={label} placeholder={placeholder ?? ""} />;
}
