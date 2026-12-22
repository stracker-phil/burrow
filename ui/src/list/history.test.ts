import { describe, expect, it } from "vitest";
import { emptyHistory, stepBack, stepForward, visit, type History, type HistoryRules } from "../index";

interface Place {
  view: string;
  row: string | null;
}

const place = (view: string, row: string | null = null): Place => ({ view, row });

const rules: HistoryRules<Place> = {
  same: (a, b) => a.view === b.view && a.row === b.row,
};

const settlingRules: HistoryRules<Place> = {
  ...rules,
  settles: (from, to) => from.view === to.view,
};

const visitAll = (places: Place[], r: HistoryRules<Place> = rules): History<Place> =>
  places.reduce((history, next, i) => visit(history, next, i * 10_000, r), emptyHistory<Place>());

describe("visit", () => {
  it("sets the first place as current without anything behind it", () => {
    const history = visit(emptyHistory<Place>(), place("inbox"), 1000, rules);

    expect(history.current).toEqual(place("inbox"));
    expect(history.back).toEqual([]);
    expect(history.forward).toEqual([]);
  });

  it("returns the history unchanged when the place is the same", () => {
    const history = visit(emptyHistory<Place>(), place("inbox", "r1"), 1000, rules);

    expect(visit(history, place("inbox", "r1"), 5000, rules)).toBe(history);
  });

  it("pushes the current place behind and makes the new one current", () => {
    const history = visitAll([place("inbox"), place("archive"), place("drafts")]);

    expect(history.current).toEqual(place("drafts"));
    expect(history.back).toEqual([place("inbox"), place("archive")]);
  });

  it("clears forward when visiting a new place", () => {
    const stepped = stepBack(visitAll([place("inbox"), place("archive")]))!;
    expect(stepped.forward).toEqual([place("archive")]);

    const history = visit(stepped, place("drafts"), 90_000, rules);

    expect(history.forward).toEqual([]);
    expect(history.back).toEqual([place("inbox")]);
    expect(history.current).toEqual(place("drafts"));
  });

  describe("settling", () => {
    it("replaces the current place without a back step when a settling move comes quickly", () => {
      let history = visit(emptyHistory<Place>(), place("inbox", "r1"), 0, settlingRules);
      history = visit(history, place("archive"), 5000, settlingRules);
      history = visit(history, place("archive", "r1"), 5300, settlingRules);
      history = visit(history, place("archive", "r2"), 5600, settlingRules);

      expect(history.current).toEqual(place("archive", "r2"));
      expect(history.back).toEqual([place("inbox", "r1")]);
    });

    it("adds a back step when the settling move comes after the default 800 ms", () => {
      let history = visit(emptyHistory<Place>(), place("inbox", "r1"), 0, settlingRules);
      history = visit(history, place("inbox", "r2"), 800, settlingRules);

      expect(history.back).toEqual([place("inbox", "r1")]);
    });

    it("replaces the current place just inside the default 800 ms", () => {
      let history = visit(emptyHistory<Place>(), place("inbox", "r1"), 0, settlingRules);
      history = visit(history, place("inbox", "r2"), 799, settlingRules);

      expect(history.back).toEqual([]);
    });

    it("uses the settleMs of the rules", () => {
      const short: HistoryRules<Place> = { ...settlingRules, settleMs: 100 };
      let history = visit(emptyHistory<Place>(), place("inbox", "r1"), 0, short);
      history = visit(history, place("inbox", "r2"), 150, short);

      expect(history.back).toEqual([place("inbox", "r1")]);
    });

    it("adds a back step for a quick move when the rules do not settle", () => {
      let history = visit(emptyHistory<Place>(), place("inbox", "r1"), 0, rules);
      history = visit(history, place("inbox", "r2"), 10, rules);

      expect(history.back).toEqual([place("inbox", "r1")]);
    });

    it("adds a back step for a quick move that does not settle", () => {
      let history = visit(emptyHistory<Place>(), place("inbox", "r1"), 0, settlingRules);
      history = visit(history, place("archive"), 10, settlingRules);

      expect(history.back).toEqual([place("inbox", "r1")]);
    });

    it("adds a back step for a settling move right after a step", () => {
      let history = visitAll([place("inbox"), place("archive"), place("drafts")], settlingRules);
      history = stepBack(history)!;
      history = visit(history, place("archive", "r1"), 20_001, settlingRules);

      expect(history.back).toEqual([place("inbox"), place("archive")]);
    });
  });

  describe("maxBack", () => {
    it("keeps at most 100 places behind by default, the newest", () => {
      const places = Array.from({ length: 150 }, (_, i) => place(`view-${i}`));

      const history = visitAll(places);

      expect(history.back).toHaveLength(100);
      expect(history.back[0]).toEqual(place("view-49"));
      expect(history.back.at(-1)).toEqual(place("view-148"));
      expect(history.current).toEqual(place("view-149"));
    });

    it("keeps at most the maxBack of the rules, the newest", () => {
      const history = visitAll([place("a"), place("b"), place("c"), place("d")], { ...rules, maxBack: 2 });

      expect(history.back).toEqual([place("b"), place("c")]);
    });

    it("keeps no place behind with a maxBack of 0", () => {
      const noBack = { ...rules, maxBack: 0 };
      const history = visitAll([place("a"), place("b"), place("c")], noBack);

      expect(history.back).toEqual([]);
      expect(history.current).toEqual(place("c"));
      expect(stepBack(history)).toBeNull();
    });
  });
});

describe("stepBack and stepForward", () => {
  it("steps back one place and keeps the one left for forward", () => {
    const history = stepBack(visitAll([place("inbox"), place("archive"), place("drafts")]))!;

    expect(history.current).toEqual(place("archive"));
    expect(history.back).toEqual([place("inbox")]);
    expect(history.forward).toEqual([place("drafts")]);
  });

  it("steps forward one place after stepping back", () => {
    const back = stepBack(visitAll([place("inbox"), place("archive"), place("drafts")]))!;

    const history = stepForward(back)!;

    expect(history.current).toEqual(place("drafts"));
    expect(history.back).toEqual([place("inbox"), place("archive")]);
    expect(history.forward).toEqual([]);
  });

  it("undoes one step with the other, several times over", () => {
    const start = visitAll([place("inbox"), place("archive"), place("drafts"), place("sent")]);

    const twiceBack = stepBack(stepBack(start)!)!;
    const again = stepForward(stepForward(twiceBack)!)!;

    expect(twiceBack.current).toEqual(place("archive"));
    expect(again.current).toEqual(start.current);
    expect(again.back).toEqual(start.back);
    expect(again.forward).toEqual(start.forward);
  });

  it("returns null going back with nothing behind", () => {
    expect(stepBack(visitAll([place("inbox")]))).toBeNull();
  });

  it("returns null going forward with nothing ahead", () => {
    expect(stepForward(visitAll([place("inbox"), place("archive")]))).toBeNull();
  });

  it("returns null in both directions for an empty history", () => {
    expect(stepBack(emptyHistory<Place>())).toBeNull();
    expect(stepForward(emptyHistory<Place>())).toBeNull();
  });

  it("returns null without a current place even when places are behind or ahead", () => {
    const withoutCurrent: History<Place> = { back: [place("inbox")], current: null, forward: [place("drafts")], visitedAt: 0 };

    expect(stepBack(withoutCurrent)).toBeNull();
    expect(stepForward(withoutCurrent)).toBeNull();
  });
});
