import ArrowLeft from "lucide-react/icons/arrow-left";
import ArrowRight from "lucide-react/icons/arrow-right";
import { runPageCommand } from "../commands/run";
import { textsOf } from "../texts";

export interface HistoryButtonsTexts {
  back: string;
  forward: string;
}

const TEXTS: HistoryButtonsTexts = { back: "Back", forward: "Forward" };

export interface HistoryButtonsProps {
  /** The page commands that step (`stepBack`, `stepForward` on the app's `History`). */
  back: string;
  forward: string;
  canBack: boolean;
  canForward: boolean;
  texts?: Partial<HistoryButtonsTexts>;
}

/** Back and Forward beside the window buttons: each runs its page command, shows the command's key in its
 *  tooltip (`TooltipHost`) and stays in place, greyed out, where there is nowhere to go. */
export function HistoryButtons({ back, forward, canBack, canForward, texts }: HistoryButtonsProps) {
  const text = textsOf(TEXTS, texts);
  return (
    <div className="history-buttons">
      <button type="button" className="icon-btn" aria-label={text.back} title={text.back} data-command={back} disabled={!canBack} onClick={() => runPageCommand(back)}>
        <ArrowLeft size={16} aria-hidden="true" />
      </button>
      <button type="button" className="icon-btn" aria-label={text.forward} title={text.forward} data-command={forward} disabled={!canForward} onClick={() => runPageCommand(forward)}>
        <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
