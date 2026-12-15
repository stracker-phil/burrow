import { Check } from "lucide-react";
import { useCallback, useEffect, useRef, type Ref } from "react";
import { keyCaps, rowsKey, type PaletteRow, type PaletteRunEvent, type PaletteSection } from "./rows";

/** Sized with the row's text, so a text size setting scales it. */
const CHECK = "1.15em";

interface Props {
  /** The listbox's id, which the input controls; row ids start with it. */
  id: string;
  label: string;
  sections: PaletteSection[];
  active: PaletteRow | null;
  loading: boolean;
  /** Shown when no row is left and none is loading; undefined shows nothing. */
  empty: string | undefined;
  onHighlight: (row: PaletteRow) => void;
  onRun: (row: PaletteRow, event: PaletteRunEvent) => void;
  /** The listbox element; the highlighted row is its `[aria-selected="true"]` child. */
  listRef?: Ref<HTMLDivElement>;
}

/** The DOM id of a row, for the input's `aria-activedescendant`. */
export const rowDomId = (listId: string, rows: PaletteRow[], row: PaletteRow | null) => (row ? `${listId}-${rows.indexOf(row)}` : undefined);

/** The sections of a palette as a listbox; the highlighted row stays in view. */
export function PaletteList({ id, label, sections, active, loading, empty, onHighlight, onRun, listRef }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const setList = useCallback(
    (element: HTMLDivElement | null) => {
      ref.current = element;
      if (typeof listRef === "function") listRef(element);
      else if (listRef) listRef.current = element;
    },
    [listRef],
  );
  const filled = sections.filter((section) => section.rows.length > 0);
  const rows = filled.flatMap((section) => section.rows);
  // Every row keeps a slot once one row fills it, so the titles and the keys line up.
  const leads = rows.some((row) => row.icon !== undefined);
  const checks = rows.some((row) => row.checked !== undefined);
  const classes = ["palette__list", leads && "palette__list--leads", checks && "palette__list--checks", "scroller"].filter(Boolean).join(" ");
  const activeId = active?.id;
  const firstId = rows[0]?.id;
  const shown = rowsKey(rows);

  // A row the pointer highlighted is under the pointer already: scrolling to it would move the list under a
  // hover (stable controls). Key moves and new rows scroll.
  const pointed = useRef<{ id: string; shown: string } | null>(null);
  const highlightByPointer = (row: PaletteRow) => {
    pointed.current = { id: row.id, shown };
    onHighlight(row);
  };

  useEffect(() => {
    const list = ref.current;
    const underPointer = pointed.current?.id === activeId && pointed.current?.shown === shown;
    if (!list || underPointer) return;
    pointed.current = null;
    // Back at the first row its caption shows too.
    if (activeId === undefined || activeId === firstId) list.scrollTop = 0;
    else list.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [activeId, firstId, shown]);

  return (
    <div
      ref={setList}
      id={id}
      className={classes}
      role="listbox"
      aria-label={label}
      aria-busy={loading}
    >
      {filled.map((section, at) => {
        const captionId = `${id}-caption-${at}`;
        return (
          <div
            key={section.caption ?? `#${at}`}
            className="palette__section"
            role={section.caption === undefined ? "presentation" : "group"}
            aria-labelledby={section.caption === undefined ? undefined : captionId}
          >
            {section.caption !== undefined && (
              <div id={captionId} className="palette__caption">
                {section.caption}
              </div>
            )}
            {section.rows.map((row) => (
              <Row key={row.id} row={row} domId={rowDomId(id, rows, row)} active={row.id === activeId} onHighlight={highlightByPointer} onRun={onRun} />
            ))}
          </div>
        );
      })}
      {rows.length === 0 && !loading && empty !== undefined && <div className="palette__empty">{empty}</div>}
    </div>
  );
}

interface RowProps {
  row: PaletteRow;
  domId: string | undefined;
  active: boolean;
  onHighlight: (row: PaletteRow) => void;
  onRun: (row: PaletteRow, event: PaletteRunEvent) => void;
}

function Row({ row, domId, active, onHighlight, onRun }: RowProps) {
  return (
    <div
      id={domId}
      className="palette__row"
      role="option"
      aria-label={row.content === undefined ? undefined : row.title}
      aria-selected={active}
      aria-checked={row.checked}
      aria-disabled={row.disabled || undefined}
      {...row.attributes}
      // Only a moved pointer highlights: a list that scrolls under a resting pointer keeps its highlight.
      onMouseMove={() => onHighlight(row)}
      onClick={(event) => !row.disabled && onRun(row, event)}
    >
      <span className="palette__lead">{row.icon}</span>
      {row.content === undefined ? (
        <>
          <span className="palette__title">
            {row.title}
            {row.note && <span className="palette__note">{row.note}</span>}
          </span>
          {row.detail && <span className="palette__detail">{row.detail}</span>}
        </>
      ) : (
        <span className="palette__content">{row.content}</span>
      )}
      {row.meta !== undefined && <span className="palette__meta">{row.meta}</span>}
      {row.keys && (
        <span className="palette__keys">
          {keyCaps(row.keys).map((cap, at) => (
            <kbd key={at} className="keycap">
              {cap}
            </kbd>
          ))}
        </span>
      )}
      {/* After the keys, in a slot every row of a list with options keeps: a check never moves a text. */}
      <Check className="palette__check" size={CHECK} strokeWidth={2.2} aria-hidden="true" visibility={row.checked ? "visible" : "hidden"} />
    </div>
  );
}
