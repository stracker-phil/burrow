interface Declaration {
  /** The innermost style rule's selector; empty outside any rule. */
  selector: string;
  property: string;
  value: string;
}

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Every declaration with the selector of the style rule it stands in, at-rules and nesting looked through,
 *  and the selectors of all style rules. */
function parse(css: string): { selectors: string[]; declarations: Declaration[] } {
  const selectors: string[] = [];
  const declarations: Declaration[] = [];
  const open: string[] = [];
  let text = "";
  let quote = "";

  const addDeclaration = () => {
    const colon = text.indexOf(":");
    const selector = open.filter((prelude) => !prelude.startsWith("@")).at(-1) ?? "";
    if (colon > 0 && open.length > 0) declarations.push({ selector, property: text.slice(0, colon).trim().toLowerCase(), value: text.slice(colon + 1).trim().toLowerCase() });
    text = "";
  };

  for (const char of withoutComments(css)) {
    if (quote) {
      if (char === quote) quote = "";
      text += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      text += char;
    } else if (char === "{") {
      const prelude = text.trim().replace(/\s+/g, " ");
      if (!prelude.startsWith("@")) selectors.push(prelude);
      open.push(prelude);
      text = "";
    } else if (char === "}") {
      addDeclaration();
      open.pop();
    } else if (char === ";") {
      addDeclaration();
    } else {
      text += char;
    }
  }
  return { selectors, declarations };
}

const SCROLLER = /\.scroller(?:--[\w-]+)?(?![\w-])/;

/** Every selector of the list names the scroller family. */
const inScrollerFamily = (selector: string) => selector !== "" && selector.split(",").every((part) => SCROLLER.test(part));

const FORBIDDEN_PROPERTIES = ["scrollbar-gutter", "scrollbar-color"];
const OVERFLOW_PROPERTIES = ["overflow", "overflow-x", "overflow-y"];

/** What a stylesheet does against the family's scroll rule, one sentence each; empty when it follows it. For
 *  an app's stylesheet test: scrollbars are the native overlay ones, never styled (`::-webkit-scrollbar`,
 *  `scrollbar-color`), no room is kept for them (`scrollbar-gutter`, `overflow: overlay`), and every box that
 *  scrolls does so through the `.scroller` classes, so no other selector sets `overflow` to `auto` or `scroll`
 *  or a `scrollbar-width`. */
export function scrollRuleProblems(css: string, file?: string): string[] {
  const where = file ? `${file}: ` : "";
  const { selectors, declarations } = parse(css);
  const problems = selectors.filter((selector) => selector.includes("::-webkit-scrollbar")).map((selector) => `${where}"${selector}" styles the scrollbar; overlay scrollbars are the system's.`);

  for (const { selector, property, value } of declarations) {
    const rule = `${where}"${selector}" sets ${property}: ${value}`;
    if (FORBIDDEN_PROPERTIES.includes(property)) problems.push(`${rule}; overlay scrollbars take no room and no color.`);
    else if (property === "scrollbar-width" && !inScrollerFamily(selector)) problems.push(`${rule}; give the element the "scroller scroller--bare" classes instead.`);
    else if (!OVERFLOW_PROPERTIES.includes(property)) continue;
    else if (/\boverlay\b/.test(value)) problems.push(`${rule}; scrollbars are overlay ones already.`);
    else if (/\b(?:auto|scroll)\b/.test(value) && !inScrollerFamily(selector)) problems.push(`${rule}; give the element the "scroller" class instead.`);
  }
  return problems;
}
