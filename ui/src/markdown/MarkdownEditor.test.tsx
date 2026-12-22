import { createRef, useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { acceptCompletion, completionStatus, currentCompletions } from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PALETTE_TOKENS } from "../index";
import { DEFAULT_HIGHLIGHT, MarkdownEditor, type MarkdownEditorHandle, type MarkdownEditorProps } from "./index";

// jsdom has no layout: CodeMirror's measuring asks ranges for rectangles, so they are empty.
beforeAll(() => {
  const noRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
  const emptyRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects ??= noRects;
  Range.prototype.getBoundingClientRect ??= emptyRect;
});

type HarnessProps = Partial<Omit<MarkdownEditorProps, "value">> & { initial?: string };

/** An app's note screen: owns the text, shows what the editor reported, and can swap the text from outside. */
function Harness({ initial = "hello world", onChange, ...props }: HarnessProps) {
  const [value, setValue] = useState(initial);
  const [key, setKey] = useState("note-1");
  return (
    <>
      <MarkdownEditor
        label="Note"
        documentKey={key}
        {...props}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
      <output>{value}</output>
      <button onClick={() => setValue(`${value}!`)}>Append from outside</button>
      <button onClick={() => setValue("a fresh text")}>Replace from outside</button>
      <button onClick={() => setKey("note-2")}>Open other note</button>
      <button>Elsewhere</button>
    </>
  );
}

const content = () => screen.getByRole("textbox", { name: "Note" });
const reported = () => screen.getByRole("status").textContent;
const viewOf = (container: HTMLElement) => EditorView.findFromDOM(container.querySelector<HTMLElement>(".cm-editor")!)!;

function type(view: EditorView, text: string) {
  act(() => {
    const at = view.state.selection.main.head;
    view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: "input.type" });
  });
}

function select(view: EditorView, anchor: number, head = anchor) {
  act(() => view.dispatch({ selection: { anchor, head } }));
}

describe("MarkdownEditor", () => {
  it("shows the value and takes its accessible name from the label", () => {
    render(<Harness initial="# Plans" label="Meeting notes" />);
    const field = screen.getByRole("textbox", { name: "Meeting notes" });
    expect(field).toHaveTextContent("# Plans");
  });

  it("reports typed text through onChange", () => {
    const onChange = vi.fn();
    const { container } = render(<Harness onChange={onChange} />);
    const view = viewOf(container);
    select(view, 5);
    type(view, ",");
    expect(onChange).toHaveBeenCalledWith("hello, world");
    expect(reported()).toBe("hello, world");
  });

  describe("a value from outside", () => {
    it("replaces the text without calling onChange", async () => {
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);
      await userEvent.click(screen.getByRole("button", { name: "Replace from outside" }));
      expect(content()).toHaveTextContent("a fresh text");
      expect(onChange).not.toHaveBeenCalled();
    });

    it("keeps the cursor when the change is after it", async () => {
      const { container } = render(<Harness />);
      const view = viewOf(container);
      select(view, 2);
      await userEvent.click(screen.getByRole("button", { name: "Append from outside" }));
      expect(content()).toHaveTextContent("hello world!");
      expect(view.state.selection.main.head).toBe(2);
    });
  });

  describe("keys", () => {
    it("wraps the selection in bold markers with Mod-b", async () => {
      const { container } = render(<Harness />);
      const view = viewOf(container);
      act(() => view.focus());
      select(view, 0, 5);
      await userEvent.keyboard("{Meta>}b{/Meta}");
      expect(reported()).toBe("**hello** world");
    });

    it("wraps the selection in italic markers with Mod-i", async () => {
      const { container } = render(<Harness />);
      const view = viewOf(container);
      act(() => view.focus());
      select(view, 6, 11);
      await userEvent.keyboard("{Meta>}i{/Meta}");
      expect(reported()).toBe("hello *world*");
    });

    it("gives the link no key by default", async () => {
      const { container } = render(<Harness />);
      const view = viewOf(container);
      act(() => view.focus());
      select(view, 0, 5);
      await userEvent.keyboard("{Meta>}k{/Meta}");
      expect(reported()).not.toMatch(/\[|\]\(/);
    });

    it("gives the link the key the app passes", async () => {
      const { container } = render(<Harness keys={{ link: "Mod-k" }} />);
      const view = viewOf(container);
      act(() => view.focus());
      select(view, 0, 5);
      await userEvent.keyboard("{Meta>}k{/Meta}");
      expect(reported()).toBe("[hello]() world");
    });

    it("removes a key the app sets to null", async () => {
      const { container } = render(<Harness keys={{ bold: null }} />);
      const view = viewOf(container);
      act(() => view.focus());
      select(view, 0, 5);
      await userEvent.keyboard("{Meta>}b{/Meta}");
      expect(reported()).not.toContain("**");
    });
  });

  describe("documentKey", () => {
    it("lets undo take typing back while the key stays", async () => {
      const { container } = render(<Harness />);
      const view = viewOf(container);
      act(() => view.focus());
      select(view, 5);
      type(view, ",");
      await userEvent.keyboard("{Meta>}z{/Meta}");
      expect(reported()).toBe("hello world");
    });

    it("starts a fresh editor without the undo history when the key changes", async () => {
      const { container } = render(<Harness />);
      type(viewOf(container), "!");
      expect(reported()).toBe("!hello world");
      await userEvent.click(screen.getByRole("button", { name: "Open other note" }));
      const fresh = viewOf(container);
      act(() => fresh.focus());
      await userEvent.keyboard("{Meta>}z{/Meta}");
      expect(reported()).toBe("!hello world");
      expect(content()).toHaveTextContent("!hello world");
    });

    it("keeps a label changed before the key changes", async () => {
      const { rerender } = render(<Harness />);
      rerender(<Harness label="Journal" />);

      await userEvent.click(screen.getByRole("button", { name: "Open other note" }));

      expect(screen.getByRole("textbox", { name: "Journal" })).toBeInTheDocument();
    });
  });

  it("calls onBlur when the editor loses focus", async () => {
    const onBlur = vi.fn();
    const { container } = render(<Harness onBlur={onBlur} />);
    act(() => viewOf(container).focus());
    expect(onBlur).not.toHaveBeenCalled();
    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    await waitFor(() => expect(onBlur).toHaveBeenCalled());
  });

  it("focuses the editor through the ref handle", () => {
    const ref = createRef<MarkdownEditorHandle>();
    render(<MarkdownEditor ref={ref} label="Note" value="hi" onChange={() => {}} />);
    expect(content()).not.toHaveFocus();
    act(() => ref.current!.focus());
    expect(content()).toHaveFocus();
  });

  it("adds the app's class beside markdown-editor", () => {
    const { container } = render(<Harness className="quick-note" />);
    expect(container.firstElementChild).toHaveClass("markdown-editor", "quick-note");
  });

  describe("mentions", () => {
    const people = [
      { label: "Anna Lindqvist", detail: "Design" },
      { label: "Ben Okafor", insert: "@ben " },
    ];

    it("asks for rows with the text typed after the trigger", async () => {
      const items = vi.fn(() => people);
      const { container } = render(<Harness initial="hi " mentions={{ items }} />);
      const view = viewOf(container);
      select(view, 3);
      act(() => view.focus());
      type(view, "@an");
      await waitFor(() => expect(items).toHaveBeenCalledWith("an"));
      await waitFor(() => expect(currentCompletions(view.state).map((row) => row.label)).toEqual(["Anna Lindqvist", "Ben Okafor"]));
    });

    it("asks with an empty query right after the trigger", async () => {
      const items = vi.fn(() => people);
      const { container } = render(<Harness initial="hi " mentions={{ items }} />);
      const view = viewOf(container);
      select(view, 3);
      act(() => view.focus());
      type(view, "@");
      await waitFor(() => expect(items).toHaveBeenCalledWith(""));
    });

    it("uses the trigger the app passes", async () => {
      const items = vi.fn(() => people);
      const { container } = render(<Harness initial="see " mentions={{ trigger: "#", items }} />);
      const view = viewOf(container);
      select(view, 4);
      act(() => view.focus());
      type(view, "#pl");
      await waitFor(() => expect(items).toHaveBeenCalledWith("pl"));
    });

    it.each([
      ["inserts the trigger and the label by default", { label: "Anna Lindqvist", detail: "Design" }, "hi @Anna Lindqvist"],
      ["inserts the row's own insert text when it has one", { label: "Ben Okafor", insert: "@ben " }, "hi @ben "],
    ])("%s", async (_, row, expected) => {
      const { container } = render(<Harness initial="hi " mentions={{ items: () => [row] }} />);
      const view = viewOf(container);
      select(view, 3);
      act(() => view.focus());
      type(view, "@");
      await waitFor(() => expect(completionStatus(view.state)).toBe("active"));
      await waitFor(() => {
        let accepted = false;
        act(() => {
          accepted = acceptCompletion(view);
        });
        expect(accepted).toBe(true);
      });
      expect(reported()).toBe(expected);
    });
  });
});

describe("DEFAULT_HIGHLIGHT", () => {
  it("paints with the token contract only", () => {
    const painted = DEFAULT_HIGHLIGHT.flatMap((style) => [style.color, style.backgroundColor]).filter((value): value is string => typeof value === "string");
    const tokens = painted.map((value) => /^var\((--[\w-]+)\)$/.exec(value)?.[1]);

    expect(painted.length).toBeGreaterThan(0);
    expect(tokens.filter((token) => !token || !(PALETTE_TOKENS as readonly string[]).includes(token))).toEqual([]);
  });
});
