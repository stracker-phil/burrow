import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import type { DataAttributes } from "../attributes";
import { returnFocus } from "../overlay/focusFallback";
import { isTopOverlay, useOverlay } from "../overlay/overlays";
import { textsOf } from "../texts";
import { PaletteList, rowDomId } from "./PaletteList";
import type { PaletteRow, PaletteRunEvent, PaletteSection } from "./rows";
import { usePaletteKeys } from "./usePaletteKeys";

export interface PaletteTexts {
  /** The accessible name of the palette and of its results. */
  label: string;
  /** The field's placeholder, which is also its accessible name. */
  placeholder: string;
  /** Shown when the query leaves no row. */
  empty: string;
}

const TEXTS: PaletteTexts = { label: "Command palette", placeholder: "Search", empty: "No results" };

export interface PaletteProps {
  /** The field's text; the app holds it, so a footer button or a row can set it (a prefix, a recent search). */
  query: string;
  /** The rows for `query`, ranked and grouped by the app. */
  sections: PaletteSection[];
  /** The rows for `query` are not there yet: the ones shown stay, and Return waits for the new ones. True from
   *  the moment the query changes, a debounce included. */
  loading?: boolean;
  onQueryChange: (query: string) => void;
  /** Return or a click on a row, with the event that did it (its ⌘ or ⌥). The palette stays open until the
   *  app closes it. */
  onRun: (row: PaletteRow, event: PaletteRunEvent) => void;
  /** Return with ⌘, ⌥, ⇧ or ⌃ runs the highlighted row through `onRun` too, kept while the rows load as plain
   *  Return is; without it such a Return is left to the app (`onKeyDown`). */
  runsModifiedReturn?: boolean;
  onClose: () => void;
  /** The app's own keys (⌘↩, ⌘C on the highlighted row), asked before the palette's; `preventDefault`
   *  keeps the key from the palette. */
  onKeyDown?: (event: KeyboardEvent<HTMLElement>, active: PaletteRow | null) => void;
  /** A short line at the end of the field's row (what the rows hold, "12 issues · 3 lists"); as a function it
   *  gets the highlighted row. */
  aside?: ReactNode | ((active: PaletteRow | null) => ReactNode);
  /** The highlighted row, each time it changes (null for none), for rows or texts of the app that follow it. */
  onHighlight?: (row: PaletteRow | null) => void;
  /** Buttons and hints below the rows; as a function it gets the highlighted row, for hints that follow it. */
  footer?: ReactNode | ((active: PaletteRow | null) => ReactNode);
  /** Inside the panel after the rows, placed by the app (a card that previews the highlighted row); as a
   *  function it gets the highlighted row. */
  overlay?: ReactNode | ((active: PaletteRow | null) => ReactNode);
  /** The rows' listbox: the highlighted row is its `[aria-selected="true"]` child, for a preview placed by it. */
  listRef?: Ref<HTMLDivElement>;
  /** `sheet` (the default) lies over the window on a scrim. `panel` is a palette that is its own window: it
   *  fills its container, is no overlay of the page and takes the keys back whenever its window gets them. */
  variant?: "sheet" | "panel";
  /** Shows the `empty` text for an empty field too; without it only a query that leaves no row says so. */
  emptyOnBlank?: boolean;
  /** On the panel. */
  attributes?: DataAttributes;
  texts?: Partial<PaletteTexts>;
}

/** The shell of a command palette, mounted while it is open: a search field over sections of rows the app
 *  supplies for the query. ↑↓ move the highlight and wrap, Return runs the highlighted row, Escape closes it;
 *  the focus stays in the field. As a sheet, a press beside the panel closes it too and the focus returns to
 *  what had it. */
export function Palette({
  query,
  sections,
  loading = false,
  onQueryChange,
  onRun,
  runsModifiedReturn = false,
  onClose,
  onKeyDown,
  aside,
  onHighlight,
  footer,
  overlay,
  listRef,
  variant = "sheet",
  emptyOnBlank = false,
  attributes,
  texts,
}: PaletteProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const sheet = variant === "sheet";
  useOverlay("sheet", panelRef, sheet);
  const listId = useId();
  const { label, placeholder, empty } = textsOf(TEXTS, texts);
  const rows = sections.flatMap((section) => section.rows);
  const { active, highlight, handleKeyDown } = usePaletteKeys({ rows, query, loading, onRun, runsModifiedReturn, onKeyDown });

  const onCloseRef = useRef(onClose);
  const onHighlightRef = useRef(onHighlight);
  useEffect(() => {
    onCloseRef.current = onClose;
    onHighlightRef.current = onHighlight;
  });
  const reported = useRef<{ id: string | undefined } | null>(null);
  // No dependencies: it compares the highlight of each render with the one reported last.
  useEffect(() => {
    if (reported.current && reported.current.id === active?.id) return;
    reported.current = { id: active?.id };
    onHighlightRef.current?.(active);
  });
  // Read during the first render: the field takes the focus before any effect runs.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const panel = panelRef.current;
    fieldRef.current?.focus();
    if (!sheet) return;
    return () => {
      // A row run on close may have focused its own target; keep that.
      const focused = document.activeElement;
      const focusLost = !focused || focused === document.body || !!panel?.contains(focused);
      if (focusLost) returnFocus(opener);
    };
  }, [opener, sheet]);

  useEffect(() => {
    if (sheet) return;
    // A window shown again gets the keys after this mounted: the field takes them then.
    const focusField = () => fieldRef.current?.focus();
    window.addEventListener("focus", focusField);
    return () => window.removeEventListener("focus", focusField);
  }, [sheet]);

  useEffect(() => {
    // Capture phase, stopped here: the window's own Escape never also runs.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || !isTopOverlay(panelRef.current)) return;
      e.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const panel = (
    <div
      {...attributes}
      ref={panelRef}
      className={sheet ? "palette__panel" : "palette__panel palette__panel--fill"}
      role="dialog"
      aria-modal={sheet || undefined}
      aria-label={label}
      onKeyDown={handleKeyDown}
      // A press on a row or a footer button leaves the focus in the field.
      onMouseDown={(e) => e.target !== fieldRef.current && e.preventDefault()}
    >
      <label className="palette__input">
        <Search className="palette__glass" size="1.06em" strokeWidth={2} aria-hidden="true" />
        <input
          ref={fieldRef}
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={rowDomId(listId, rows, active)}
          aria-label={placeholder}
          placeholder={placeholder}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        {aside !== undefined && <span className="palette__aside">{typeof aside === "function" ? aside(active) : aside}</span>}
      </label>
      <PaletteList
        id={listId}
        label={label}
        sections={sections}
        active={active}
        loading={loading}
        empty={emptyOnBlank || query.trim() !== "" ? empty : undefined}
        onHighlight={highlight}
        onRun={onRun}
        listRef={listRef}
      />
      {overlay !== undefined && (typeof overlay === "function" ? overlay(active) : overlay)}
      {footer !== undefined && <div className="palette__footer">{typeof footer === "function" ? footer(active) : footer}</div>}
    </div>
  );
  if (!sheet) return panel;

  return createPortal(
    <div className="palette" onMouseDown={(e) => e.target === e.currentTarget && isTopOverlay(panelRef.current) && onClose()}>
      {panel}
    </div>,
    document.body,
  );
}
