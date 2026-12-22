/** Case and accents don't count. */
export const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const WORD_BREAK = /[\s:·/_›-]+/u;

/** The characters of `needle` appear in order in `hay` ("tsb" → "Toggle Sidebar"). */
function subsequence(hay: string, needle: string[]): boolean {
  let at = 0;
  for (const c of hay) if (c === needle[at]) at += 1;
  return at === needle.length;
}

const withoutSpaces = (text: string) => text.replace(/\s+/g, "");

/** An entry's texts, folded and split once. */
interface Prepared {
  name: string;
  words: string[];
  hay: string;
  compact: string;
}

/** A query, folded and split once. */
interface Needle {
  text: string;
  words: string[];
  letters: string[];
}

function prepare(label: string, detail: string): Prepared {
  const name = fold(label);
  return { name, words: name.split(WORD_BREAK), hay: `${name} ${fold(detail)}`, compact: withoutSpaces(name) };
}

function needleOf(query: string): Needle {
  const text = fold(query.trim());
  return { text, words: text.split(/\s+/), letters: [...withoutSpaces(text)] };
}

function rankPrepared(entry: Prepared, needle: Needle): number | null {
  const query = needle.text;
  if (!query) return 0;
  if (entry.name.startsWith(query)) return 0;
  if (entry.words.some((word) => word.startsWith(query))) return 1;
  if (needle.words.every((word) => entry.hay.includes(word))) return 2;
  return subsequence(entry.compact, needle.letters) ? 3 : null;
}

/** How well an entry matches a query: the label starting with it, then a word of the label, then every query
 *  word somewhere in label or detail, then scattered letters. Case, accents and the query's outer spaces don't
 *  count. Lower is better; null doesn't match. */
export function rankMatch(label: string, detail: string, query: string): number | null {
  return rankPrepared(prepare(label, detail), needleOf(query));
}

/** Items whose texts are folded once, for a list ranked anew on each keystroke. */
export interface RankIndex<T> {
  /** The matching items, best first; ties keep their order. */
  ranked: (query: string) => T[];
  /** The matching items in their own order. */
  matching: (query: string) => T[];
}

/** Folds the texts of `items` once; build it when the items change, not per query. */
export function rankIndex<T>(items: readonly T[], text: (item: T) => [label: string, detail: string]): RankIndex<T> {
  const entries = items.map((item) => ({ item, prepared: prepare(...text(item)) }));
  const ranks = (query: string) => {
    const needle = needleOf(query);
    return entries.map((entry) => rankPrepared(entry.prepared, needle));
  };
  return {
    ranked: (query) => {
      const rank = ranks(query);
      return entries
        .map((entry, index) => ({ item: entry.item, index, rank: rank[index] }))
        .filter((entry): entry is { item: T; index: number; rank: number } => entry.rank !== null)
        .sort((a, b) => a.rank - b.rank || a.index - b.index)
        .map((entry) => entry.item);
    },
    matching: (query) => {
      const rank = ranks(query);
      return entries.filter((_, index) => rank[index] !== null).map((entry) => entry.item);
    },
  };
}

/** The matching items, best first; ties keep their order. */
export function ranked<T>(items: readonly T[], query: string, text: (item: T) => [label: string, detail: string]): T[] {
  return rankIndex(items, text).ranked(query);
}

/** The matching items in their own order, for lists whose order means something. */
export function matching<T>(items: readonly T[], query: string, text: (item: T) => [label: string, detail: string]): T[] {
  return rankIndex(items, text).matching(query);
}
