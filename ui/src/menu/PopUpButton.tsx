import ChevronsUpDown from "lucide-react/icons/chevrons-up-down";
import { useCallback, useState, type ReactNode, type Ref } from "react";
import type { DataAttributes } from "../attributes";
import { openMenu, useMenuOpenOn, type MenuEntry } from "./menuState";
import { classNames } from "../classNames";

export interface PopUpOption<T extends string | number> {
  value: T;
  label: string;
  /** Greyed out in the menu: listed, never chosen. */
  disabled?: boolean;
  /** The menu row's tooltip (the full path behind a short name). */
  title?: string;
  /** On the option's menu row. */
  attributes?: DataAttributes;
}

/** Choices under a caption, e.g. the light and the dark schemes. */
export interface PopUpGroup<T extends string | number> {
  caption: string;
  options: readonly PopUpOption<T>[];
}

const isGroup = <T extends string | number>(entry: PopUpOption<T> | PopUpGroup<T>): entry is PopUpGroup<T> => "caption" in entry;

export interface PopUpButtonProps<T extends string | number> {
  value: T;
  /** The choices, some of them grouped under captions. */
  options: readonly (PopUpOption<T> | PopUpGroup<T>)[];
  onChange: (value: T) => void;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  /** For a `<label htmlFor>` naming it; the label also names its menu. */
  id?: string;
  disabled?: boolean;
  className?: string;
  /** A search field's placeholder, for a long list of choices. */
  search?: string;
  /** Shown, muted, while `value` is none of the choices. */
  placeholder?: string;
  /** The button and its menu in the monospace font, for code-like names (tables, columns). */
  mono?: boolean;
  /** Before the value: a line icon, as on a toolbar's pop-up. */
  icon?: ReactNode;
  /** Before the value, muted: what the choice is ("Profile"). */
  caption?: string;
  /** Without the chevron, for a toolbar where the icon or caption already says it opens a menu. It keeps the
   *  width of its widest choice. */
  plain?: boolean;
  /** On the button; an option's own go on its menu row. */
  attributes?: DataAttributes;
  ref?: Ref<HTMLButtonElement>;
}

/** A macOS pop-up button: the current choice and a chevron, opening the choices as a menu that starts on the
 *  current one. It is as wide as its widest choice or its placeholder (or as its container makes it), so a
 *  choice never resizes it. */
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
  placeholder,
  mono,
  icon,
  caption,
  plain,
  attributes,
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
  const choices = options.flatMap((entry) => (isGroup(entry) ? entry.options : [entry]));
  const current = choices.find((o) => o.value === value);

  const show = () => {
    if (!button) return;
    const row = (o: PopUpOption<T>): MenuEntry => ({
      text: o.label,
      title: o.title,
      attributes: o.attributes,
      checked: o.value === value,
      disabled: o.disabled,
      run: () => {
        if (o.value !== value) onChange(o.value);
      },
    });
    const entries = options.flatMap((entry, at): MenuEntry[] => {
      if (isGroup(entry)) return [{ caption: entry.caption }, ...entry.options.map(row)];
      // A separator ends the group before it, so a single choice after a group is not read as part of it.
      const afterGroup = at > 0 && isGroup(options[at - 1]);
      return afterGroup ? ["separator", row(entry)] : [row(entry)];
    });
    openMenu(entries, button, label ?? button.labels?.[0]?.textContent ?? undefined, { search, mono });
  };

  return (
    <button
      {...attributes}
      ref={attach}
      type="button"
      id={id}
      className={classNames("popup-button", mono && "popup-button--mono", className)}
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
      {icon && (
        <span className="popup-button__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {caption && <span className="popup-button__caption">{caption}</span>}
      <span className="popup-button__value">
        {current ? <span>{current.label}</span> : <span data-placeholder="">{placeholder ?? ""}</span>}
        {choices.map((o) => (
          <span key={String(o.value)} className="popup-button__sizer" aria-hidden="true">
            {o.label}
          </span>
        ))}
        {placeholder !== undefined && (
          <span className="popup-button__sizer" aria-hidden="true">
            {placeholder}
          </span>
        )}
      </span>
      {!plain && <ChevronsUpDown className="popup-button__chevron" size="0.92em" strokeWidth={2.2} aria-hidden="true" />}
    </button>
  );
}
