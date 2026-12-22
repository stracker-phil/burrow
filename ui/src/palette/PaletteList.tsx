import Check from "lucide-react/icons/check";
import { memo, useCallback, useEffect, useMemo, useRef, type Ref } from "react";
import type { IndexedRows, PaletteRow, PaletteRunEvent } from "./rows";
import { classNames } from "../classNames";
import { KeycapList, keyCaps } from "../keys/KeyCaps";

/** Sized with the row's text, so a text size setting scales it. */
const CHECK = "1.15em";

interface Props {
  /** The listbox's id, which the input controls; row ids start with it. */
  id: string;
  label: string;
  /** The sections' rows, indexed once (`indexRows`). */
  indexed: IndexedRows;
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
export const rowDomId = (listId: string, { places }: IndexedRows, row: PaletteRow | null) => (row ? `${listId}-${places.get(row.id)}` : undefined);

/** A key for each section: its caption, made unique when two sections share one. */
function sectionKeys(sections: IndexedRows["filled"]): string[] {
  const seen = new Map<string, number>();
  return sections.map((section, at) => {
    if (section.caption === undefined) return `#${at}`;
    const count = seen.get(section.caption) ?? 0;
    seen.set(section.caption, count + 1);
    return count === 0 ? section.caption : `${section.caption}#${count}`;
  });
}

/** The sections of a palette as a listbox; the highlighted row stays in view. Every row is drawn: an arrow key
 *  renders only the two rows whose highlight changed, so a few thousand rows stay quick, but a list that may
 *  grow past that is capped by the app (a "more results" row). */
export function PaletteList({ id, label, indexed, active, loading, empty, onHighlight, onRun, listRef }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const setList = useCallback(
    (element: HTMLDivElement | null) => {
      ref.current = element;
      if (typeof listRef === "function") listRef(element);
      else if (listRef) listRef.current = element;
    },
    [listRef],
  );
  const { filled, rows, shown } = indexed;
  const { leads, checks, keys } = useMemo(
    () => ({
      // Every row keeps a slot once one row fills it, so the titles and the keys line up.
      leads: indexed.rows.some((row) => row.icon !== undefined),
      checks: indexed.rows.some((row) => row.checked !== undefined),
      keys: sectionKeys(indexed.filled),
    }),
    [indexed],
  );
  const classes = classNames("palette__list", leads && "palette__list--leads", checks && "palette__list--checks", "scroller");
  const activeId = active?.id;
  const firstId = rows[0]?.id;

  // A row the pointer highlighted is under the pointer already: scrolling to it would move the list under a
  // hover (stable controls). Key moves and new rows scroll.
  const pointed = useRef<{ id: string; shown: string } | null>(null);
  // The rows get callbacks that never change, so a row renders again only when its own props do.
  const latest = useRef({ onHighlight, onRun, shown });
  useEffect(() => {
    latest.current = { onHighlight, onRun, shown };
  });
  const highlightByPointer = useCallback((row: PaletteRow) => {
    pointed.current = { id: row.id, shown: latest.current.shown };
    latest.current.onHighlight(row);
  }, []);
  const run = useCallback((row: PaletteRow, event: PaletteRunEvent) => latest.current.onRun(row, event), []);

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
            key={keys[at]}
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
              <Row
                key={row.id}
                row={row}
                domId={rowDomId(id, indexed, row)}
                active={row.id === activeId}
                check={checks}
                onHighlight={highlightByPointer}
                onRun={run}
              />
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
  /** The list has options: the row keeps a check slot. */
  check: boolean;
  onHighlight: (row: PaletteRow) => void;
  onRun: (row: PaletteRow, event: PaletteRunEvent) => void;
}

const Row = memo(function Row({ row, domId, active, check, onHighlight, onRun }: RowProps) {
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
          <KeycapList caps={keyCaps(row.keys)} />
        </span>
      )}
      {/* After the keys, in a slot every row of a list with options keeps: a check never moves a text. */}
      {check && <Check className="palette__check" size={CHECK} strokeWidth={2.2} aria-hidden="true" visibility={row.checked ? "visible" : "hidden"} />}
    </div>
  );
});
