import Search from "lucide-react/icons/search";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import type { DataAttributes } from "../attributes";
import { classNames } from "../classNames";

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** The field's accessible name; its placeholder too, unless `placeholder` says otherwise. */
  label: string;
  placeholder?: string;
  /** The leading icon; a magnifier by default, `null` for none. */
  icon?: ReactNode;
  /** Return (backwards with ⇧), with the text as it stands: the next match, the first result. */
  onEnter?: (value: string, backwards: boolean) => void;
  /** Shown at the field's end ("3 of 12"), in a slot that keeps its place while it changes. */
  status?: string;
  inputRef?: Ref<HTMLInputElement>;
  className?: string;
  attributes?: DataAttributes;
}

/** A search or filter field: a leading icon and a bare input in one frame. The first Escape clears it; with
 *  nothing to clear, Escape is the window's (it closes a sheet or leaves a mode). What it narrows is the app's. */
export function SearchField({ value, onChange, label, placeholder = label, icon, onEnter, status, inputRef, className, attributes }: SearchFieldProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // WebKit reports the key press that ends a composition with `isComposing` false and key code 229.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.key === "Enter" && onEnter) {
      event.preventDefault();
      onEnter(value, event.shiftKey);
    }
    if (event.key !== "Escape" || !value) return;
    event.preventDefault();
    event.stopPropagation();
    onChange("");
  };
  return (
    <label {...attributes} className={classNames("search-field", className)}>
      {icon === undefined ? <Search size={14} aria-hidden="true" /> : icon}
      <input
        ref={inputRef}
        className="search-field__input"
        type="search"
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {status !== undefined && (
        <span className="search-field__status" aria-live="polite">
          {status}
        </span>
      )}
    </label>
  );
}
