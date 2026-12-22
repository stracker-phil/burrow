/** The editor's formatting as pure edits of the text and the selection, and the one change between two texts.
 *  From Daybook's quick notes and Hamster's year notes. */

/** Replace `from`–`to` with `text`, then select `select`. */
export interface Edit {
  from: number;
  to: number;
  text: string;
  select: [number, number];
}

/** How many `char`s run directly before `index` (backwards) or from it (forwards). */
function runBefore(value: string, index: number, char: string): number {
  let count = 0;
  while (value[index - 1 - count] === char) count++;
  return count;
}
function runFrom(value: string, index: number, char: string): number {
  let count = 0;
  while (value[index + count] === char) count++;
  return count;
}

/** Does a run of markers carry this emphasis? Bold needs 2 or more, italic an odd count. */
const carries = (run: number, marker: string) => (marker.length === 2 ? run >= 2 : run % 2 === 1);

/** Bold (`**`) or italic (`*`): wraps the selection, or unwraps it when it is already wrapped (markers just
 *  outside or included in the selection). Without a selection, the markers go around the caret, and come off
 *  again when the caret sits between an empty pair. */
export function toggleWrap(value: string, start: number, end: number, marker: "**" | "*"): Edit {
  const char = marker[0];
  const size = marker.length;
  const before = runBefore(value, start, char);
  const after = runFrom(value, end, char);
  // Also a caret between an empty pair, so a second press takes back the first.
  if (carries(before, marker) && carries(after, marker)) {
    const text = value.slice(start, end);
    return { from: start - size, to: end + size, text, select: [start - size, end - size] };
  }
  const selected = value.slice(start, end);
  const lead = runFrom(selected, 0, char);
  const trail = runBefore(selected, selected.length, char);
  if (selected.length > 2 * size && carries(lead, marker) && carries(trail, marker)) {
    const text = selected.slice(size, -size);
    return { from: start, to: end, text, select: [start, start + text.length] };
  }
  return { from: start, to: end, text: `${marker}${selected}${marker}`, select: [start + size, end + size] };
}

/** A list item's start: a bullet (`-`, `*`, `+`) or a number (`1.`, `1)`), then a space. */
const MARKER = String.raw`\s*(?:[-*+]|\d+[.)])\s+`;
const TASK = new RegExp(String.raw`^(${MARKER})\[([ xX])\]`);
const ITEM = new RegExp(`^${MARKER}`);

function toggledTask(line: string, blankToo: boolean): string {
  const task = TASK.exec(line);
  if (task) return `${task[1]}[${task[2] === " " ? "x" : " "}]${line.slice(task[0].length)}`;
  const item = ITEM.exec(line);
  if (item) return `${item[0]}[ ] ${line.slice(item[0].length)}`;
  if (!line.trim() && !blankToo) return line;
  const indent = line.slice(0, line.length - line.trimStart().length);
  return `${indent}- [ ] ${line.slice(indent.length)}`;
}

/** A task, as in Obsidian: a line becomes a todo (`- [ ] `), a list item gains a checkbox, and a todo is ticked
 *  or unticked. With several lines selected, each non-empty line changes. */
export function toggleTask(value: string, start: number, end: number): Edit {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const lastEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const newline = value.indexOf("\n", lastEnd);
  const to = newline === -1 ? value.length : newline;
  const lines = value.slice(from, to).split("\n");
  const text = lines.map((line) => toggledTask(line, lines.length === 1)).join("\n");
  if (lines.length > 1) return { from, to, text, select: [from, from + text.length] };
  const shift = text.length - (to - from);
  const clamp = (index: number) => Math.min(from + text.length, Math.max(from, index + shift));
  return { from, to, text, select: [clamp(start), clamp(end)] };
}

const OPEN_U = "<u>";
const CLOSE_U = "</u>";

/** Underline as `<u>…</u>`: wraps the selection, or unwraps it when the tags sit just outside or at its ends. */
export function toggleUnderline(value: string, start: number, end: number): Edit {
  if (value.slice(start - OPEN_U.length, start) === OPEN_U && value.slice(end, end + CLOSE_U.length) === CLOSE_U) {
    const text = value.slice(start, end);
    return { from: start - OPEN_U.length, to: end + CLOSE_U.length, text, select: [start - OPEN_U.length, end - OPEN_U.length] };
  }
  const selected = value.slice(start, end);
  if (selected.startsWith(OPEN_U) && selected.endsWith(CLOSE_U) && selected.length >= OPEN_U.length + CLOSE_U.length) {
    const text = selected.slice(OPEN_U.length, -CLOSE_U.length);
    return { from: start, to: end, text, select: [start, start + text.length] };
  }
  return { from: start, to: end, text: `${OPEN_U}${selected}${CLOSE_U}`, select: [start + OPEN_U.length, end + OPEN_U.length] };
}

const LINK = /\[([^\]\n]*)\]\(([^)\n]*)\)/g;
const URL_TEXT = /^[a-z][a-z0-9+.-]*:\/\/\S+$/i;

/** A link: inside `[text](url)` the link goes and its text stays selected; a selected URL becomes `[](url)` with
 *  the caret in the brackets; other text becomes `[text]()` with the caret in the parentheses. */
export function toggleLink(value: string, start: number, end: number): Edit {
  const lineFrom = value.lastIndexOf("\n", start - 1) + 1;
  const newline = value.indexOf("\n", start);
  const line = value.slice(lineFrom, newline === -1 ? value.length : newline);
  for (const match of line.matchAll(LINK)) {
    const from = lineFrom + match.index;
    const to = from + match[0].length;
    if (start >= from && end <= to) {
      const text = match[1];
      return { from, to, text, select: [from, from + text.length] };
    }
  }
  const selected = value.slice(start, end);
  if (URL_TEXT.test(selected)) return { from: start, to: end, text: `[](${selected})`, select: [start + 1, start + 1] };
  const caret = start + selected.length + 3;
  return { from: start, to: end, text: `[${selected}]()`, select: [caret, caret] };
}

/** The `[ ]` or `[x]` of a todo line, as offsets within the line; null for other lines. */
export function taskBox(line: string): { from: number; to: number } | null {
  const task = TASK.exec(line);
  if (!task) return null;
  const from = task[1].length;
  return { from, to: from + 3 };
}

/** The one change that turns `before` into `after`, or `null` when they are equal. */
export function textChange(before: string, after: string): { from: number; to: number; insert: string } | null {
  if (before === after) return null;
  let start = 0;
  const shorter = Math.min(before.length, after.length);
  while (start < shorter && before[start] === after[start]) start++;
  let end = 0;
  while (end < shorter - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}
