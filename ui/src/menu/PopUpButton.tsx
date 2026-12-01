import { ChevronsUpDown } from "lucide-react";
import { useCallback, useState, type Ref } from "react";
import { openMenu, useMenuOpenOn } from "./menuState";

export interface PopUpOption<T extends string | number> {
  value: T;
  label: string;
}

export interface PopUpButtonProps<T extends string | number> {
  value: T;
  options: readonly PopUpOption<T>[];
  onChange: (value: T) => void;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  /** For a `<label htmlFor>` naming it; the label also names its menu. */
  id?: string;
  disabled?: boolean;
  className?: string;
  /** A search field's placeholder, for a long list of choices. */
  search?: string;
  ref?: Ref<HTMLButtonElement>;
}

/** A macOS pop-up button: the current choice and a chevron, opening the choices as a menu that starts on the
 *  current one. It is as wide as its widest choice (or as its container makes it), so a choice never resizes it. */
export function PopUpButton<T extends string | number>({
  value,
  options,
  onChange,
  "aria-label": label,
  "aria-invalid": invalid,
  id,
  disabled,
  className,
  search,
  ref,
}: PopUpButtonProps<T>) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const attach = useCallback(
    (element: HTMLButtonElement | null) => {
      setButton(element);
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    },
    [ref],
  );
  const open = useMenuOpenOn(button);
  const current = options.find((o) => o.value === value);

  const show = () => {
    if (!button) return;
    const entries = options.map((o) => ({
      text: o.label,
      checked: o.value === value,
      run: () => {
        if (o.value !== value) onChange(o.value);
      },
    }));
    openMenu(entries, button, label ?? button.labels?.[0]?.textContent ?? undefined, { search });
  };

  return (
    <button
      ref={attach}
      type="button"
      id={id}
      className={className ? `popup-button ${className}` : "popup-button"}
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-haspopup="menu"
      aria-expanded={open}
      disabled={disabled}
      onClick={show}
      onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        if (!open) show();
      }}
    >
      <span className="popup-button__value">
        <span>{current?.label ?? ""}</span>
        {options.map((o) => (
          <span key={String(o.value)} className="popup-button__sizer" aria-hidden="true">
            {o.label}
          </span>
        ))}
      </span>
      <ChevronsUpDown className="popup-button__chevron" size="0.92em" strokeWidth={2.2} aria-hidden="true" />
    </button>
  );
}
