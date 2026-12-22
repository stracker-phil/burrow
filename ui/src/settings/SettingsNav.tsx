import { useEffect, useRef, useState, type ReactNode } from "react";
import { matchesBinding } from "../keys/chord";
import { isRecordingTarget } from "../keys/dispatch";
import { overlayTakesKeys } from "../overlay/overlays";
import { pageGroups, searchSettings, type SettingsMatch, type SettingsPage } from "./pages";
import { focusSettingsSearch, holdSettingsSearch } from "./searchFocus";

export interface SettingsTexts {
  /** The accessible name of the page list. */
  nav: string;
  /** The accessible name of the search field. */
  search: string;
  searchPlaceholder: string;
  /** The accessible name of the list of hits. */
  results: string;
  noResults: string;
  /** Read out while searching: how many pages and rows match. */
  resultCount: (count: number) => string;
  /** The accessible name of the back button on a detail, with the page it returns to. */
  back: (page: string) => string;
}

interface ItemProps extends SettingsMatch {
  current: string;
  onPick: (match: SettingsMatch) => void;
}

function NavItem({ page, row, current, onPick }: ItemProps) {
  return (
    <button
      {...(row ? undefined : page.attributes)}
      type="button"
      className={row ? "settings-nav__item settings-nav__item--row" : "settings-nav__item"}
      aria-label={row ? `${row.title}, ${page.title}` : undefined}
      aria-current={!row && current === page.id ? "page" : undefined}
      data-page={row ? undefined : page.id}
      onClick={() => onPick({ page, row })}
    >
      {page.icon !== undefined && (
        <span className="settings-nav__icon" aria-hidden="true">
          {page.icon}
        </span>
      )}
      <span className="settings-nav__text">
        <span className="settings-nav__title">{page.title}</span>
        {row && <span className="settings-nav__row">{row.title}</span>}
      </span>
    </button>
  );
}

interface Props {
  pages: readonly SettingsPage[];
  /** The id of the page shown. */
  current: string;
  text: SettingsTexts;
  /** Stays under the list, outside its scroller, during a search too. */
  footer?: ReactNode;
  onPick: (match: SettingsMatch) => void;
}

/** The page list under its group headings. Typing in the search replaces it with every matching page and
 *  row, best first; Return opens the first hit, Escape clears the search, ⌘F focuses it. */
export function SettingsNav({ pages, current, text, footer, onPick }: Props) {
  const [query, setQuery] = useState("");
  const fieldRef = useRef<HTMLInputElement>(null);
  const searching = query.trim() !== "";
  const results = searching ? searchSettings(pages, query) : [];

  useEffect(() => holdSettingsSearch(fieldRef.current), []);

  useEffect(() => {
    // Bubble phase: an app's own ⌘F command, which stops the event, goes first.
    const onKey = (event: KeyboardEvent) => {
      if (!matchesBinding(event, "Mod+F") || isRecordingTarget(event.target) || overlayTakesKeys()) return;
      event.preventDefault();
      focusSettingsSearch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <nav className="settings-nav" aria-label={text.nav}>
      <div className="settings-nav__strip" data-tauri-drag-region />
      <input
        ref={fieldRef}
        className="input settings-nav__search"
        type="search"
        aria-label={text.search}
        placeholder={text.searchPlaceholder}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          // WebKit reports the key press that ends a composition with `isComposing` false and key code 229.
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          if (event.key === "Enter" && results[0]) onPick(results[0]);
          if (event.key !== "Escape" || !query) return;
          // This Escape is the search's; the next one is the window's.
          event.preventDefault();
          event.stopPropagation();
          setQuery("");
        }}
      />
      <div className="settings-nav__list scroller">
        {/* Mounted before the first hit, so a screen reader announces every change of the count. */}
        <div role="status">
          {searching && results.length === 0 && <p className="settings-nav__empty">{text.noResults}</p>}
          {results.length > 0 && <span className="visually-hidden">{text.resultCount(results.length)}</span>}
        </div>
        {results.length > 0 && (
          <div className="settings-nav__group" role="group" aria-label={text.results}>
            {results.map((match) => (
              <NavItem key={`${match.page.id}\n${match.row?.id ?? ""}`} {...match} current={current} onPick={onPick} />
            ))}
          </div>
        )}
        {!searching &&
          pageGroups(pages).map(({ group, pages: listed }, at) => (
            <div key={`${at}:${group ?? ""}`} className="settings-nav__group" role="group" aria-label={group}>
              {group !== undefined && (
                <div className="settings-nav__heading" aria-hidden="true">
                  {group}
                </div>
              )}
              {listed.map((page) => (
                <NavItem key={page.id} page={page} current={current} onPick={onPick} />
              ))}
            </div>
          ))}
      </div>
      {footer !== undefined && footer !== null && <div className="settings-nav__foot">{footer}</div>}
    </nav>
  );
}
