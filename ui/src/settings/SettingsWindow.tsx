import ChevronLeft from "lucide-react/icons/chevron-left";
import { useState, type ReactNode } from "react";
import { textsOf } from "../texts";
import { openedPage, type SettingsMatch, type SettingsPage } from "./pages";
import { OpenSettingsContext, RevealContext, type RevealTarget } from "./reveal";
import { SettingsNav, type SettingsTexts } from "./SettingsNav";

const TEXTS: SettingsTexts = {
  nav: "Settings pages",
  search: "Search Settings",
  searchPlaceholder: "Search",
  results: "Results",
  noResults: "No Results",
  resultCount: (count) => (count === 1 ? "1 result" : `${count} results`),
  back: (page) => `Back to ${page}`,
};

/** A row to open the current page at. A new object for every ask, so the same row is revealed again. */
export interface SettingsReveal {
  /** The row's `anchor`. */
  row: string;
}

export interface SettingsWindowProps {
  /** The pages in list order. */
  pages: readonly SettingsPage[];
  /** The page shown: a page id, or `<page id>/<detail id>` for a page one level down. The app holds it, so it
   *  can open Settings on a page and remember the last one. */
  page: string;
  onPageChange: (page: string) => void;
  /** Opens the page scrolled to this row, washed in the accent once (`resolveSettingsTarget` finds page and
   *  row for an id). */
  reveal?: SettingsReveal;
  /** Shown under the page list, whatever it lists: whose settings these are (a profile, an account). Its
   *  role and content are the app's; the search does not find it. */
  navFooter?: ReactNode;
  texts?: Partial<SettingsTexts>;
}

interface Pick {
  request: object;
  row: string;
  /** The page the hit opens; the pick waits until it is shown. */
  page?: string;
  /** The app's `reveal` when the hit was picked; a newer one goes before the pick, a cleared one does not. */
  over: SettingsReveal | undefined;
}

/** Where a reveal request was shown, and whether that page has been left since. */
interface RevealHome {
  request: object;
  page: string;
  left: boolean;
}

function nextHome(home: RevealHome | null, asked: Pick, shown: string): RevealHome | null {
  if (home?.request !== asked.request) return !asked.page || asked.page === shown ? { request: asked.request, page: shown, left: false } : home;
  return !home.left && home.page !== shown ? { ...home, left: true } : home;
}

/** The Settings window in System Settings layout: the page list with its search on the left, the current
 *  page's title in the strip and its content scrolling beside it. A picked row hit opens its page scrolled to
 *  the row and washes it in the accent, again on every pick. Closing and hiding the window is the app's. */
export function SettingsWindow({ pages, page, onPageChange, reveal, navFooter, texts }: SettingsWindowProps) {
  const text = textsOf(TEXTS, texts);
  const [picked, setPicked] = useState<Pick | null>(null);
  const [home, setHome] = useState<RevealHome | null>(null);
  const opened = openedPage(pages, page);
  const shown = opened && (opened.detail !== undefined && opened.page.detail ? `${opened.page.id}/${opened.detail}` : opened.page.id);
  const asked: Pick | undefined = (picked && (reveal === undefined || picked.over === reveal) ? picked : undefined) ?? (reveal && { request: reveal, row: reveal.row, over: reveal });
  // A request belongs to the page it was first shown on and expires once that page is left, so a row that
  // mounts there later (a switch turned on minutes after the search) does not scroll the page.
  const next = asked && shown ? nextHome(home, asked, shown) : home;
  if (next !== home) setHome(next);
  if (!opened || !shown) return null;
  const { page: current, detail } = opened;
  const sub = detail !== undefined && current.detail ? { id: detail, title: current.detail.title(detail), Component: current.detail.component } : undefined;

  const live = asked && next?.request === asked.request && !next.left;
  const target: RevealTarget | undefined = live ? { request: asked.request, id: asked.row, under: current.rows?.find((row) => row.id === asked.row)?.under } : undefined;

  const pick = ({ page: hit, row }: SettingsMatch) => {
    if (row) setPicked({ request: {}, row: row.id, over: reveal, page: hit.id });
    onPageChange(hit.id);
  };

  return (
    <div className="settings">
      <SettingsNav pages={pages} current={current.id} text={text} footer={navFooter} onPick={pick} />
      <div className="settings__pane">
        <header className="settings__strip" data-tauri-drag-region>
          {sub && (
            <button type="button" className="icon-btn settings__back" aria-label={text.back(current.title)} onClick={() => onPageChange(current.id)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          )}
          <h2 className="settings__title" data-tauri-drag-region>
            {sub ? sub.title : current.title}
          </h2>
        </header>
        <div key={sub ? `${current.id}/${sub.id}` : current.id} className="settings__body scroller">
          <OpenSettingsContext value={onPageChange}>
            {sub ? (
              <sub.Component id={sub.id} />
            ) : (
              <>
                {current.intro && <p className="settings__intro">{current.intro}</p>}
                <RevealContext value={target}>
                  <current.component />
                </RevealContext>
              </>
            )}
          </OpenSettingsContext>
        </div>
      </div>
    </div>
  );
}
