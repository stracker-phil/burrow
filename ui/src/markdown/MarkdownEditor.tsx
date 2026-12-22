import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { autocompletion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, redo, undo } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, indentUnit, syntaxHighlighting, type TagStyle } from "@codemirror/language";
import { Annotation, Compartment, EditorState, Transaction, type Extension } from "@codemirror/state";
import { EditorView, keymap, placeholder as placeholderText, type Command, type KeyBinding } from "@codemirror/view";
import { taskBox, textChange, toggleLink, toggleTask, toggleUnderline, toggleWrap, type Edit } from "./edits";
import { blockQuotes, DEFAULT_HIGHLIGHT, editorTheme } from "./look";
import { classNames } from "../classNames";

/** The formatting keys, in CodeMirror's notation (`Mod-b`); null leaves the action without a key. */
export interface MarkdownKeys {
  bold: string | null;
  italic: string | null;
  underline: string | null;
  task: string | null;
  link: string | null;
}

/** ⌘K stays the palette's: the link has no key unless the app gives it one. */
const DEFAULT_KEYS: MarkdownKeys = { bold: "Mod-b", italic: "Mod-i", underline: null, task: "Mod-l", link: null };

/** One row of the mention list. */
export interface MentionItem {
  label: string;
  /** What replaces the trigger and the typed text; `<trigger><label>` by default. */
  insert?: string;
  /** A second, muted text at the row's end. */
  detail?: string;
}

export interface MentionSource {
  /** The character that opens the list; `@` by default. */
  trigger?: string;
  /** The rows for the text typed after the trigger (empty right after it). */
  items: (query: string) => readonly MentionItem[] | Promise<readonly MentionItem[]>;
}

/** A formatting action, as its key runs it. */
export type MarkdownAction = keyof MarkdownKeys;

export interface MarkdownEditorHandle {
  focus: () => void;
  /** Re-reads the text's size after a CSS change, such as a font size. */
  requestMeasure: () => void;
  /** Runs a formatting action on the selection, as its key does (a toolbar button, a menu item, a page
   *  command); false while read-only or before the editor is up. */
  format: (action: MarkdownAction) => boolean;
  /** Undoes or redoes the last edit; false when there is none. */
  undo: () => boolean;
  redo: () => boolean;
}

export interface MarkdownEditorProps {
  /** The text. A value from outside changes only the differing span and keeps the cursor and the undo
   *  history. A value the editor itself reported earlier (the app's state lagging behind the typing) never
   *  replaces what was typed since. */
  value: string;
  onChange: (value: string) => void;
  /** A new key starts a fresh editor and undo history (another note). */
  documentKey?: string;
  /** The accessible name. */
  label: string;
  /** Shows the text without letting it change (a note being synced, a locked entry); keys, clicks on todos and
   *  `format` change nothing. */
  readOnly?: boolean;
  placeholder?: string;
  onBlur?: () => void;
  autoFocus?: boolean;
  keys?: Partial<MarkdownKeys>;
  /** The syntax highlight; `DEFAULT_HIGHLIGHT` reads only the token contract. A module constant: a new array
   *  starts a new editor. */
  highlight?: readonly TagStyle[];
  /** A click on a todo's box ticks it. On by default. */
  clickableTasks?: boolean;
  mentions?: MentionSource;
  /** A CSP nonce for the styles CodeMirror injects, where the page's server hands one out (Tauri does not: there
   *  the CSP allows the injected styles instead). */
  cspNonce?: string;
  /** The app's own CodeMirror extensions (a line marker, more keys). A module constant, as `highlight`. */
  extensions?: readonly Extension[];
  className?: string;
  ref?: Ref<MarkdownEditorHandle>;
}

/** Text the page puts in; it isn't reported back as an edit. */
const external = Annotation.define<boolean>();

function editCommand(compute: (text: string, from: number, to: number) => Edit): Command {
  return (view) => {
    const { from, to } = view.state.selection.main;
    const edit = compute(view.state.doc.toString(), from, to);
    view.dispatch({
      changes: { from: edit.from, to: edit.to, insert: edit.text },
      selection: { anchor: edit.select[0], head: edit.select[1] },
      scrollIntoView: true,
      userEvent: "input.format",
    });
    return true;
  };
}

const COMMANDS: Record<keyof MarkdownKeys, Command> = {
  bold: editCommand((text, from, to) => toggleWrap(text, from, to, "**")),
  italic: editCommand((text, from, to) => toggleWrap(text, from, to, "*")),
  underline: editCommand(toggleUnderline),
  task: editCommand(toggleTask),
  link: editCommand(toggleLink),
};

function formatKeymap(keys: MarkdownKeys): Extension {
  const bindings: KeyBinding[] = (Object.keys(COMMANDS) as (keyof MarkdownKeys)[]).flatMap((name) => {
    const key = keys[name];
    return key ? [{ key, run: COMMANDS[name] }] : [];
  });
  return keymap.of([...bindings, { key: "Tab", run: indentMore, shift: indentLess }]);
}

/** The todo box under the pointer: where its mark sits and whether it is ticked; null elsewhere. */
function taskBoxAt(view: EditorView, event: MouseEvent): { mark: number; ticked: boolean } | null {
  const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (pos === null) return null;
  const line = view.state.doc.lineAt(pos);
  const box = taskBox(line.text);
  if (!box || pos < line.from + box.from || pos > line.from + box.to) return null;
  return { mark: line.from + box.from + 1, ticked: line.text[box.from + 1] !== " " };
}

const tickTasks = EditorView.domEventHandlers({
  mousedown(event, view) {
    const box = view.state.readOnly ? null : taskBoxAt(view, event);
    if (!box) return false;
    view.dispatch({ changes: { from: box.mark, to: box.mark + 1, insert: box.ticked ? " " : "x" }, userEvent: "input.task" });
    event.preventDefault();
    return true;
  },
});

const locking = (readOnly: boolean): Extension => [EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)];

/** The accessible name and the placeholder change in place, keeping the editor. */
const naming = (label: string, placeholder: string | undefined): Extension => [
  EditorView.contentAttributes.of({ "aria-label": label, spellcheck: "true" }),
  placeholder ? placeholderText(placeholder) : [],
];

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `items` is read on each keystroke, so a new function each render keeps the editor. */
function mentionCompletion(trigger: string, items: () => MentionSource["items"] | undefined): Extension {
  const typed = new RegExp(`${escapeRegExp(trigger)}[^\\s${escapeRegExp(trigger)}]*$`);
  return autocompletion({
    icons: false,
    override: [
      async (context: CompletionContext): Promise<CompletionResult | null> => {
        const match = context.matchBefore(typed);
        if (!match) return null;
        const before = match.from > 0 ? context.state.sliceDoc(match.from - 1, match.from) : "";
        if (before && !/\s|[([{]/.test(before)) return null;
        const source = items();
        if (!source) return null;
        const rows = await source(match.text.slice(trigger.length));
        return {
          from: match.from,
          filter: false,
          options: rows.map((item) => ({ label: item.label, detail: item.detail, apply: item.insert ?? `${trigger}${item.label}` })),
        };
      },
    ],
  });
}

/** CodeMirror 6 with Markdown, as in Obsidian's source mode: the syntax stays visible and dimmed, ⌘B, ⌘I and ⌘L
 *  format (keys the app can change), Tab indents, and an optional list completes mentions. */
export function MarkdownEditor({
  value,
  onChange,
  documentKey,
  label,
  readOnly = false,
  placeholder,
  onBlur,
  autoFocus,
  keys,
  highlight = DEFAULT_HIGHLIGHT,
  clickableTasks = true,
  mentions,
  cspNonce,
  extensions: appExtensions,
  className,
  ref,
}: MarkdownEditorProps) {
  const parent = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const [names] = useState(() => new Compartment());
  const [lock] = useState(() => new Compartment());
  const latest = useRef({ value, onChange, onBlur, autoFocus, mentions, label, placeholder, readOnly });
  useEffect(() => {
    latest.current = { value, onChange, onBlur, autoFocus, mentions, label, placeholder, readOnly };
  });
  // The texts reported and not yet seen back as `value`, oldest first: a `value` among them is a late echo.
  const reported = useRef<string[]>([]);

  const { bold, italic, underline, task, link } = { ...DEFAULT_KEYS, ...keys };
  const mentionTrigger = mentions ? (mentions.trigger ?? "@") : null;
  const extensions = useMemo<Extension[]>(
    () => [
      history(),
      formatKeymap({ bold, italic, underline, task, link }),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      markdown({ base: markdownLanguage }),
      syntaxHighlighting(HighlightStyle.define([...highlight])),
      blockQuotes,
      editorTheme,
      indentUnit.of("    "),
      EditorState.tabSize.of(4),
      EditorView.lineWrapping,
      names.of(naming(latest.current.label, latest.current.placeholder)),
      lock.of(locking(latest.current.readOnly)),
      clickableTasks ? tickTasks : [],
      mentionTrigger ? mentionCompletion(mentionTrigger, () => latest.current.mentions?.items) : [],
      cspNonce ? EditorView.cspNonce.of(cspNonce) : [],
      ...(appExtensions ?? []),
      EditorView.domEventHandlers({ blur: () => latest.current.onBlur?.() }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !update.transactions.some((tr) => tr.annotation(external))) {
          const text = update.state.doc.toString();
          reported.current = [...reported.current.slice(-50), text];
          latest.current.onChange(text);
        }
      }),
    ],
    [bold, italic, underline, task, link, highlight, clickableTasks, mentionTrigger, cspNonce, appExtensions, names, lock],
  );

  useEffect(() => {
    if (!parent.current) return;
    const editor = new EditorView({ parent: parent.current, state: EditorState.create({ doc: latest.current.value, extensions }) });
    view.current = editor;
    // The extensions carry the names of their first render; a label changed since must reach a new editor.
    editor.dispatch({ effects: [names.reconfigure(naming(latest.current.label, latest.current.placeholder)), lock.reconfigure(locking(latest.current.readOnly))] });
    reported.current = [];
    if (latest.current.autoFocus) editor.focus();
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, [documentKey, extensions, names, lock]);

  useEffect(() => {
    view.current?.dispatch({ effects: names.reconfigure(naming(label, placeholder)) });
  }, [names, label, placeholder]);

  useEffect(() => {
    view.current?.dispatch({ effects: lock.reconfigure(locking(readOnly)) });
  }, [lock, readOnly]);

  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const echo = reported.current.lastIndexOf(value);
    if (echo >= 0) {
      // The app caught up to a text typed here; what was typed since stays.
      reported.current = reported.current.slice(echo + 1);
      return;
    }
    reported.current = [];
    const change = textChange(editor.state.doc.toString(), value);
    if (change) editor.dispatch({ changes: change, annotations: [external.of(true), Transaction.addToHistory.of(false)] });
  }, [value]);

  useImperativeHandle(
    ref,
    () => {
      const running = (command: Command) => () => {
        const editor = view.current;
        return editor !== null && !editor.state.readOnly && command(editor);
      };
      return {
        focus: () => view.current?.focus(),
        requestMeasure: () => view.current?.requestMeasure(),
        format: (action) => running(COMMANDS[action])(),
        undo: running(undo),
        redo: running(redo),
      };
    },
    [],
  );

  return <div ref={parent} className={classNames("markdown-editor", className)} />;
}
