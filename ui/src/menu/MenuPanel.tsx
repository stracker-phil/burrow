import Check from "lucide-react/icons/check";
import ChevronRight from "lucide-react/icons/chevron-right";
import Search from "lucide-react/icons/search";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ariaKeyShortcuts, chordLabel } from "../keys/chord";
import { isDisabled, isEnabled, isItem, narrowed, nextEnabled, rowStartingWith, startRow } from "./keys";
import type { MenuEntry, MenuItem } from "./menuState";
import { place, type Placement } from "./placement";
import { classNames } from "../classNames";

const rowId = (rowIds: string, index: number) => `${rowIds}-row-${index}`;

/** Sized with the row's text, so a text size setting scales it. */
const ICON = "1.08em";

function swallowSpace(e: KeyboardEvent) {
  if (e.key === " ") e.preventDefault();
}

interface Props {
  entries: MenuEntry[];
  label: string;
  /** A search field's placeholder (`openMenu`'s `search`). */
  search?: string;
  /** The rows in the monospace font (`openMenu`'s `mono`); submenus follow. */
  mono?: boolean;
  /** The text shown when the search leaves no row. */
  noMatch: (query: string) => string;
  placement: Placement;
  /** Starts with a row highlighted: the checked one, else the first. */
  highlight: boolean;
  /** Closes every panel, then runs the row. */
  onChoose: (item: MenuItem) => void;
  /** A submenu's ←: back to its parent row. */
  onBack?: () => void;
}

interface Section {
  caption?: string;
  /** Each entry with its index in `entries`. */
  entries: [MenuEntry, number][];
}

interface Submenu {
  index: number;
  items: MenuEntry[];
  label: string;
  placement: Placement;
  focused: boolean;
}

/** A caption starts a captioned section, which runs to the next caption or separator. */
function sectionsOf(entries: MenuEntry[]): Section[] {
  const sections: Section[] = [{ entries: [] }];
  entries.forEach((entry, index) => {
    const last = sections[sections.length - 1];
    if (entry !== "separator" && "caption" in entry) sections.push({ caption: entry.caption, entries: [] });
    else if (entry === "separator" && last.caption !== undefined) sections.push({ entries: [[entry, index]] });
    else last.entries.push([entry, index]);
  });
  return sections.filter((section) => section.caption !== undefined || section.entries.length > 0);
}

/** One menu panel: its rows, the keys that move through them, and the submenu of the highlighted row. */
export function MenuPanel({ entries: all, label, search, mono, noMatch, placement, highlight, onChoose, onBack }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const rowIds = useId();
  const isSubmenu = onBack !== undefined;
  const [query, setQuery] = useState("");
  const entries = search ? narrowed(all, query) : all;
  const enabled = entries.flatMap((entry, index) => (isEnabled(entry) ? [index] : []));
  const [active, setActive] = useState(() => (highlight || search ? startRow(all) : -1));
  // The width it opened with, so narrowing the rows doesn't make it jump.
  const [width, setWidth] = useState<number | null>(null);
  const [submenu, setSubmenu] = useState<Submenu | null>(null);
  const [position, setPosition] = useState<CSSProperties>({ left: 0, top: 0, visibility: "hidden" });
  // A check column only when a row is a choice, so the texts of a menu line up.
  const checks = all.some((entry) => isItem(entry) && entry.checked !== undefined);

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const size = { width: panel.offsetWidth, height: panel.offsetHeight };
    setPosition(place(placement, size, { width: window.innerWidth, height: window.innerHeight }));
    if (search) setWidth(panel.offsetWidth);
  }, [placement, search]);

  const rowOf = (index: number) => (index >= 0 ? ref.current?.querySelector<HTMLElement>(`[data-index="${index}"]`) : null);

  // The focus follows the highlight, unless a submenu opened from the keyboard holds it, or the search field. The
  // panel is hidden until it is placed, and a hidden element takes no focus, so it focuses again once placed.
  useEffect(() => {
    // A submenu the pointer opened leaves the keys with its parent row until a row of its own is highlighted.
    if (submenu?.focused || (isSubmenu && active < 0)) return;
    if (search) {
      field.current?.focus({ preventScroll: true });
      rowOf(active)?.scrollIntoView?.({ block: "nearest" });
      return;
    }
    (rowOf(active) ?? ref.current)?.focus({ preventScroll: true });
    rowOf(active)?.scrollIntoView?.({ block: "nearest" });
  }, [active, submenu, search, position, isSubmenu]);

  const narrow = (text: string) => {
    setQuery(text);
    setSubmenu(null);
    setActive(narrowed(all, text).findIndex(isEnabled));
  };

  const openSubmenu = (index: number, focused: boolean) => {
    const entry = entries[index];
    const row = rowOf(index);
    if (!row || !isItem(entry) || !entry.items) return;
    const { left, top, right, bottom } = row.getBoundingClientRect();
    setSubmenu({ index, items: entry.items, label: entry.text, placement: { beside: { left, top, right, bottom } }, focused });
  };

  const choose = (index: number) => {
    const entry = entries[index];
    if (!isEnabled(entry)) return;
    if (entry.items) openSubmenu(index, true);
    else onChoose(entry);
  };

  const hover = (index: number) => {
    const entry = entries[index];
    if (!isEnabled(entry)) return;
    setActive(index);
    if (entry.items) openSubmenu(index, false);
    else setSubmenu(null);
  };

  // A submenu belongs to its row: the highlight moving on from the keyboard closes it.
  const move = (index: number) => {
    setActive(index);
    if (submenu && submenu.index !== index) setSubmenu(null);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return;
    // In the search field only the keys that move through the rows or choose one belong to the menu.
    if (search && !["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
    switch (e.key) {
      case "ArrowDown":
        move(nextEnabled(enabled, active, 1));
        break;
      case "ArrowUp":
        move(nextEnabled(enabled, active, -1));
        break;
      case "Home":
        if (enabled.length) move(enabled[0]);
        break;
      case "End":
        if (enabled.length) move(enabled[enabled.length - 1]);
        break;
      case "Enter":
        if (active >= 0) choose(active);
        break;
      case " ":
        // The focus goes back to the opener before the key comes up, and a Space keyup there would press it again.
        window.addEventListener("keyup", swallowSpace, { capture: true, once: true });
        if (active >= 0) choose(active);
        break;
      case "ArrowRight": {
        const entry = entries[active];
        if (entry && isItem(entry) && entry.items) openSubmenu(active, true);
        break;
      }
      case "ArrowLeft":
        onBack?.();
        break;
      case "Tab":
        break;
      default: {
        if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey) return;
        const match = rowStartingWith(entries, enabled, active, e.key);
        if (match !== undefined) move(match);
      }
    }
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      <div
        ref={ref}
        className={classNames("menu", checks && "menu--checks", mono && "menu--mono", "scroller")}
        role="menu"
        aria-label={label}
        tabIndex={-1}
        style={width ? { ...position, width } : position}
        onKeyDown={onKeyDown}
        onMouseLeave={() => {
          // With a search field the highlight stays for ↩.
          if (!submenu && !search) setActive(-1);
        }}
      >
        {search && (
          <label className="menu__search">
            <Search size={ICON} strokeWidth={2} aria-hidden="true" />
            <input
              ref={field}
              aria-label={search}
              aria-activedescendant={active >= 0 ? rowId(rowIds, active) : undefined}
              placeholder={search}
              value={query}
              onChange={(e) => narrow(e.target.value)}
            />
          </label>
        )}
        {sectionsOf(entries).map((section, at) => (
          <MenuSection key={at} section={section} rowIds={rowIds} active={active} openIndex={submenu?.index ?? null} onHover={hover} onChoose={choose} />
        ))}
        {search && entries.length === 0 && <div className="menu__empty">{noMatch(query.trim())}</div>}
      </div>
      {submenu && (
        <MenuPanel
          key={submenu.index}
          entries={submenu.items}
          label={submenu.label}
          mono={mono}
          noMatch={noMatch}
          placement={submenu.placement}
          highlight={submenu.focused}
          onChoose={onChoose}
          onBack={() => setSubmenu(null)}
        />
      )}
    </>
  );
}

interface SectionProps {
  section: Section;
  rowIds: string;
  active: number;
  openIndex: number | null;
  onHover: (index: number) => void;
  onChoose: (index: number) => void;
}

function MenuSection({ section, rowIds, active, openIndex, onHover, onChoose }: SectionProps) {
  const rows = section.entries.map(([entry, index]) =>
    isItem(entry) ? (
      <MenuRow key={index} id={rowId(rowIds, index)} item={entry} index={index} active={index === active} open={index === openIndex} onHover={onHover} onChoose={onChoose} />
    ) : (
      <div key={index} className="menu__separator" role="separator" />
    ),
  );
  if (section.caption === undefined) return <>{rows}</>;
  return (
    <div className="menu__group" role="group" aria-label={section.caption}>
      <span className="menu__caption" aria-hidden="true">
        {section.caption}
      </span>
      {rows}
    </div>
  );
}

interface RowProps {
  id: string;
  item: MenuItem;
  index: number;
  active: boolean;
  open: boolean;
  onHover: (index: number) => void;
  onChoose: (index: number) => void;
}

function MenuRow({ id, item, index, active, open, onHover, onChoose }: RowProps) {
  const choice = item.checked !== undefined;
  const role = !choice ? "menuitem" : item.toggle ? "menuitemcheckbox" : "menuitemradio";
  const disabled = isDisabled(item);
  const classes = classNames("menu__item", item.danger && "menu__item--danger", item.detail && "menu__item--detail");
  return (
    <button
      {...item.attributes}
      id={id}
      type="button"
      role={role}
      tabIndex={-1}
      data-index={index}
      className={classes}
      title={item.title}
      style={item.indent ? ({ "--menu-indent": item.indent } as CSSProperties) : undefined}
      data-active={active || undefined}
      aria-checked={choice ? item.checked : undefined}
      aria-disabled={disabled || undefined}
      aria-haspopup={item.items ? "menu" : undefined}
      aria-expanded={item.items ? open : undefined}
      aria-keyshortcuts={ariaKeyShortcuts(item.keys)}
      onMouseEnter={() => onHover(index)}
      onClick={() => onChoose(index)}
    >
      {/* Every row of a menu with choices keeps the check's place, so a check never moves a text. */}
      <Check className="menu__check" size={ICON} strokeWidth={2.2} aria-hidden="true" visibility={item.checked ? "visible" : "hidden"} />
      {item.icon && <span className="menu__icon">{item.icon}</span>}
      <span className="menu__text">
        <span className="menu__label">{item.text}</span>
        {item.detail && <span className="menu__detail">{item.detail}</span>}
      </span>
      {/* The space keeps the hint a word of its own in the row's name; a flex row draws no space. */}
      {item.hint && (
        <>
          {" "}
          <span className="menu__hint">{item.hint}</span>
        </>
      )}
      {item.keys && (
        <span className="menu__hint" aria-hidden="true">
          {chordLabel(item.keys)}
        </span>
      )}
      {item.items && <ChevronRight className="menu__submenu" size={ICON} strokeWidth={2} aria-hidden="true" />}
    </button>
  );
}
