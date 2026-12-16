import type { SchemePerMode } from "../theme/theme";
import { onRadioGroupKeyDown, radioTabIndex } from "../radio/radioKeys";

export interface SchemeTile<T extends string> {
  id: T;
  label: string;
  /** The scheme the tile is drawn in; a scheme per mode draws the light one left and the dark one right. */
  scheme: string | SchemePerMode;
}

/** A miniature window. Its `data-scheme` makes the app's palette apply inside it, so its parts read the
 *  palette tokens directly and show that scheme's colors. */
function MiniWindow({ scheme, half }: { scheme: string; half?: boolean }) {
  return (
    <span className={half ? "settings-tile__window settings-tile__window--half" : "settings-tile__window"} data-scheme={scheme}>
      <span className="settings-tile__sidebar">
        <span className="settings-tile__entry" />
      </span>
      <span className="settings-tile__content">
        <span className="settings-tile__block" />
      </span>
    </span>
  );
}

interface Props<T extends string> {
  label: string;
  tiles: readonly SchemeTile<T>[];
  value: T | null;
  onChange: (id: T) => void;
}

/** One tile per choice, the chosen one ringed; the arrow keys move the choice. */
export function SchemeTiles<T extends string>({ label, tiles, value, onChange }: Props<T>) {
  const anyChecked = tiles.some((tile) => tile.id === value);
  return (
    <div className="settings-tiles" role="radiogroup" aria-label={label} onKeyDown={onRadioGroupKeyDown}>
      {tiles.map(({ id, label: name, scheme }, at) => (
        <button
          key={id}
          type="button"
          role="radio"
          className="settings-tile"
          aria-checked={value === id}
          tabIndex={radioTabIndex(value === id, anyChecked, at === 0)}
          onClick={() => onChange(id)}
        >
          <span className="settings-tile__frame" aria-hidden="true">
            <MiniWindow scheme={typeof scheme === "string" ? scheme : scheme.light} />
            {typeof scheme !== "string" && <MiniWindow scheme={scheme.dark} half />}
          </span>
          <span className="settings-tile__label">{name}</span>
        </button>
      ))}
    </div>
  );
}
