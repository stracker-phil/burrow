/** Where a window was, before and after the current place; the nearest is last in `back` and in `forward`. */
export interface History<P> {
  back: P[];
  current: P | null;
  forward: P[];
  /** When the current place was visited (ms), so a quick run of moves counts as one step. */
  visitedAt: number;
}

export interface HistoryRules<P> {
  /** The same place: visiting it again changes nothing. */
  same: (a: P, b: P) => boolean;
  /** A move from `from` to `to` that, done within `settleMs` of the last one, replaces it instead of adding a
   *  step (↑↓ through a list is one step back, not one per row). Default: never. */
  settles?: (from: P, to: P) => boolean;
  /** Default 800. */
  settleMs?: number;
  /** Places kept behind the current one; default 100. */
  maxBack?: number;
}

export function emptyHistory<P>(): History<P> {
  return { back: [], current: null, forward: [], visitedAt: 0 };
}

/** The history after the window moved to `place` at `now`: the current place goes back and forward is
 *  cleared, unless the move settles (see `HistoryRules.settles`). */
export function visit<P>(history: History<P>, place: P, now: number, rules: HistoryRules<P>): History<P> {
  const { current } = history;
  if (current === null) return { ...history, current: place, visitedAt: now };
  if (rules.same(current, place)) return history;
  const quick = now - history.visitedAt < (rules.settleMs ?? 800) && (rules.settles?.(current, place) ?? false);
  const back = quick ? history.back : kept([...history.back, current], rules.maxBack ?? 100);
  return { back, current: place, forward: [], visitedAt: now };
}

/** The newest `max` places; `slice(-0)` would keep them all. */
const kept = <P>(places: P[], max: number): P[] => (max > 0 ? places.slice(-max) : []);

/** One step back; null when there is nowhere to go. */
export function stepBack<P>(history: History<P>): History<P> | null {
  const target = history.back.at(-1);
  if (target === undefined || history.current === null) return null;
  return { back: history.back.slice(0, -1), current: target, forward: [...history.forward, history.current], visitedAt: 0 };
}

/** One step forward; null when there is nowhere to go. */
export function stepForward<P>(history: History<P>): History<P> | null {
  const target = history.forward.at(-1);
  if (target === undefined || history.current === null) return null;
  return { back: [...history.back, history.current], current: target, forward: history.forward.slice(0, -1), visitedAt: 0 };
}
