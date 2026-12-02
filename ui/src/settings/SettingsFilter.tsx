import { Search } from "lucide-react";

export interface SettingsFilterProps {
  value: string;
  onChange: (value: string) => void;
  /** The field's accessible name. */
  label: string;
  placeholder?: string;
}

/** A filter field at the top of a long Settings page (shortcuts, accounts, rules). The first Escape clears
 *  it; with nothing to clear, Escape is the window's. What it narrows is the page's. */
export function SettingsFilter({ value, onChange, label, placeholder }: SettingsFilterProps) {
  return (
    <label className="settings-filter">
      <Search size={14} aria-hidden="true" />
      <input
        className="settings-filter__input"
        type="search"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // WebKit reports the key press that ends a composition with `isComposing` false and key code 229.
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          if (event.key !== "Escape" || !value) return;
          event.preventDefault();
          event.stopPropagation();
          onChange("");
        }}
      />
    </label>
  );
}
