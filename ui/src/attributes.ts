/** `data-*` attributes an app puts on a shared component's element: a hook for its automation (a test or
 *  presenter driver) or its own styles. A name Burrow sets on that element itself (`data-active`,
 *  `data-dragging`) stays Burrow's; an app picks names of its own. */
export type DataAttributes = Record<`data-${string}`, string>;
