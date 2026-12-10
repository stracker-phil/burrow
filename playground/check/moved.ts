/** Each probed control's box on the page, by probe index, as "x,y,width,height" with scrolling taken out. */
export type Boxes = Record<string, string>;

/** The controls whose box changed between two looks; a control that left the page is not counted. */
export function movedControls(before: Boxes, after: Boxes): string[] {
  return Object.keys(before)
    .filter((probe) => probe in after && before[probe] !== after[probe])
    .map((probe) => `#${probe} ${before[probe]} → ${after[probe]}`);
}
