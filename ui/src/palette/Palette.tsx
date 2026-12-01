import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isTopOverlay, useOverlay } from "../overlay/overlays";
import { textsOf } from "../texts";
import { PaletteList, rowDomId } from "./PaletteList";
import type { PaletteRow, PaletteSection } from "./rows";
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
  /** Return or a click on a row. The palette stays open until the app closes it. */
  onRun: (row: PaletteRow) => void;
  onClose: () => void;
  /** The app's own keys (⌘↩, ⌘C on the highlighted row), asked before the palette's; `preventDefault`
   *  keeps the key from the palette. */
  onKeyDown?: (event: KeyboardEvent<HTMLElement>, active: PaletteRow | null) => void;
  /** Buttons and hints below the rows; as a function it gets the highlighted row, for hints that follow it. */
  footer?: ReactNode | ((active: PaletteRow | null) => ReactNode);
  texts?: Partial<PaletteTexts>;
}

/** The shell of a command palette, mounted while it is open: a search field over sections of rows the app
 *  supplies for the query. ↑↓ move the highlight and wrap, Return runs the highlighted row, Escape and a press
 *  beside the panel close it; the focus stays in the field and returns to what had it. */
export function Palette({ query, sections, loading = false, onQueryChange, onRun, onClose, onKeyDown, footer, texts }: PaletteProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  useOverlay("sheet", panelRef);
  const listId = useId();
  const { label, placeholder, empty } = textsOf(TEXTS, texts);
  const rows = sections.flatMap((section) => section.rows);
  const { active, highlight, handleKeyDown } = usePaletteKeys({ rows, query, loading, onRun, onKeyDown });

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Read during the first render: the field takes the focus before any effect runs.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const panel = panelRef.current;
    fieldRef.current?.focus();
    return () => {
      // A row run on close may have focused its own target; keep that.
      const focused = document.activeElement;
      const focusLost = !focused || focused === document.body || !!panel?.contains(focused);
      if (focusLost && opener?.isConnected) opener.focus();
    };
  }, [opener]);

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

  return createPortal(
    <div className="palette" onMouseDown={(e) => e.target === e.currentTarget && isTopOverlay(panelRef.current) && onClose()}>
      <div
        ref={panelRef}
        className="palette__panel"
        role="dialog"
        aria-modal="true"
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
        </label>
        <PaletteList id={listId} label={label} sections={sections} active={active} loading={loading} empty={empty} onHighlight={highlight} onRun={onRun} />
        {footer !== undefined && <div className="palette__footer">{typeof footer === "function" ? footer(active) : footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
