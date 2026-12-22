import { createRef, useState } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorView } from "@codemirror/view";
import { beforeAll, describe, expect, it } from "vitest";
import { MarkdownEditor, type MarkdownEditorHandle } from "./index";

beforeAll(() => {
  const noRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
  const emptyRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects ??= noRects;
  Range.prototype.getBoundingClientRect ??= emptyRect;
});

const viewOf = (container: HTMLElement) => EditorView.findFromDOM(container.querySelector<HTMLElement>(".cm-editor")!)!;
const textOf = (container: HTMLElement) => viewOf(container).state.doc.toString();

function type(view: EditorView, text: string) {
  act(() => {
    const at = view.state.doc.length;
    view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: "input.type" });
  });
}

/** An app whose stored text lags: what the editor reports reaches `value` only when "Catch up" is pressed. */
function LaggingApp() {
  const [value, setValue] = useState("Soup");
  const [reports, setReports] = useState<string[]>([]);
  return (
    <>
      <MarkdownEditor label="Recipe" value={value} onChange={(text) => setReports((all) => [...all, text])} />
      <button onClick={() => setValue(reports[0])}>Catch up one</button>
      <button onClick={() => setValue("Stew")}>Replace from outside</button>
    </>
  );
}

describe("MarkdownEditor value from a lagging app", () => {
  it("keeps what was typed when the app's value catches up to an older report", async () => {
    const { container } = render(<LaggingApp />);
    const view = viewOf(container);
    type(view, " a");
    type(view, "nd");

    await userEvent.click(screen.getByRole("button", { name: "Catch up one" }));

    expect(textOf(container)).toBe("Soup and");
  });

  it("still takes a value that comes from outside", async () => {
    const { container } = render(<LaggingApp />);
    type(viewOf(container), " a");

    await userEvent.click(screen.getByRole("button", { name: "Replace from outside" }));

    expect(textOf(container)).toBe("Stew");
  });
});

describe("MarkdownEditor handle", () => {
  function setup(readOnly = false) {
    const ref = createRef<MarkdownEditorHandle>();
    const reports: string[] = [];
    const result = render(<MarkdownEditor ref={ref} label="Recipe" value="salt" readOnly={readOnly} onChange={(text) => reports.push(text)} />);
    act(() => viewOf(result.container).dispatch({ selection: { anchor: 0, head: 4 } }));
    return { ref, reports, ...result };
  }

  it("formats the selection as the action's key does", () => {
    const { ref, reports, container } = setup();

    let ran = false;
    act(() => {
      ran = ref.current!.format("bold");
    });

    expect(ran).toBe(true);
    expect(textOf(container)).toBe("**salt**");
    expect(reports.at(-1)).toBe("**salt**");
  });

  it("undoes and redoes an edit", () => {
    const { ref, container } = setup();
    act(() => void ref.current!.format("italic"));

    act(() => void ref.current!.undo());
    expect(textOf(container)).toBe("salt");

    act(() => void ref.current!.redo());
    expect(textOf(container)).toBe("*salt*");
  });

  it("says when there is nothing to undo", () => {
    const { ref } = setup();
    expect(ref.current!.undo()).toBe(false);
  });

  it("changes nothing while read-only", () => {
    const { ref, container } = setup(true);

    let ran = true;
    act(() => {
      ran = ref.current!.format("bold");
    });

    expect(ran).toBe(false);
    expect(textOf(container)).toBe("salt");
    expect(screen.getByRole("textbox", { name: "Recipe" })).toHaveAttribute("contenteditable", "false");
  });

  it("becomes editable again when readOnly is lifted", () => {
    const ref = createRef<MarkdownEditorHandle>();
    const { rerender, container } = render(<MarkdownEditor ref={ref} label="Recipe" value="salt" readOnly onChange={() => {}} />);
    rerender(<MarkdownEditor ref={ref} label="Recipe" value="salt" onChange={() => {}} />);
    act(() => viewOf(container).dispatch({ selection: { anchor: 0, head: 4 } }));

    act(() => void ref.current!.format("bold"));

    expect(textOf(container)).toBe("**salt**");
  });
});
