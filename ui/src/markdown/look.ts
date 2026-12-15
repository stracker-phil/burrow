import { syntaxTree, type TagStyle } from "@codemirror/language";
import { RangeSetBuilder } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { tags } from "@lezer/highlight";

/** Headings, emphasis, code, quotes and links styled, the markers dimmed (the last entry); contract colors only. */
export const DEFAULT_HIGHLIGHT: readonly TagStyle[] = [
  { tag: tags.heading1, fontWeight: "700", fontSize: "1.3em" },
  { tag: tags.heading2, fontWeight: "700", fontSize: "1.15em" },
  { tag: tags.heading, fontWeight: "700" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.monospace, fontFamily: "var(--font-mono)", backgroundColor: "var(--fill-subtle)", borderRadius: "calc(3 * var(--px))" },
  { tag: tags.quote, color: "var(--text-secondary)" },
  { tag: [tags.link, tags.url], color: "var(--accent-text)" },
  { tag: [tags.processingInstruction, tags.angleBracket, tags.tagName], color: "var(--text-muted)" },
];

/** CodeMirror injects its own styles outside any cascade layer, where they beat `@layer burrow`; so the
 *  editor's look is an editor theme. Colors are the token contract's, sizes the metrics'. */
export const editorTheme = EditorView.theme({
  "&": { color: "var(--text)", backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-ui)", lineHeight: "1.6" },
  ".cm-content": { caretColor: "var(--text)" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--text)" },
  ".cm-placeholder": { color: "var(--text-muted)" },
  ".cm-md-quote": { borderLeft: "calc(3 * var(--px)) solid var(--border)", backgroundColor: "var(--fill-subtle)" },
  ".cm-tooltip": {
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-lg)",
    backgroundColor: "var(--panel-bg)",
    boxShadow: "var(--shadow-popover)",
    color: "var(--text)",
    overflow: "hidden",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": { padding: "calc(6 * var(--px))", fontFamily: "var(--font-ui)", maxHeight: "calc(240 * var(--px))" },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-2)",
    height: "var(--menu-row-h)",
    padding: "0 var(--space-2)",
    borderRadius: "var(--radius-sm)",
    fontSize: "var(--fs-body)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--menu-highlight)", color: "var(--menu-highlight-text)" },
  ".cm-completionDetail": { marginLeft: "auto", fontStyle: "normal", color: "var(--text-muted)" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionDetail": { color: "inherit" },
  ".cm-completionMatchedText": { textDecoration: "none", fontWeight: "600" },
});

const quoteLine = Decoration.line({ class: "cm-md-quote" });

/** A bar and a tint on every line a block quote spans. */
export const blockQuotes = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
        this.decorations = this.build(update.view);
      }
    }
    build(view: EditorView): DecorationSet {
      const builder = new RangeSetBuilder<Decoration>();
      let last = -1;
      for (const { from, to } of view.visibleRanges) {
        syntaxTree(view.state).iterate({
          from,
          to,
          enter: (node) => {
            if (node.name !== "Blockquote") return;
            for (let pos = node.from; pos <= node.to; ) {
              const line = view.state.doc.lineAt(pos);
              if (line.from > last) builder.add(line.from, line.from, quoteLine);
              last = line.from;
              pos = line.to + 1;
            }
            return false;
          },
        });
      }
      return builder.finish();
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
