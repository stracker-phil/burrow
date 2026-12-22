import { describe, expect, it } from "vitest";
import { taskBox, textChange, toggleLink, toggleTask, toggleUnderline, toggleWrap, type Edit } from "./index";

const apply = (value: string, edit: Edit) => value.slice(0, edit.from) + edit.text + value.slice(edit.to);

describe("toggleWrap", () => {
  it("wraps the selection and selects the same text inside the markers", () => {
    const edit = toggleWrap("say hi", 4, 6, "**");
    expect(apply("say hi", edit)).toBe("say **hi**");
    expect(edit.select).toEqual([6, 8]);
  });

  it.each([
    ["the text inside the markers", 6, 8],
    ["the text with its markers", 4, 10],
  ])("unwraps a selection that covers %s", (_, start, end) => {
    expect(apply("say **hi**", toggleWrap("say **hi**", start, end, "**"))).toBe("say hi");
  });

  it("tells italic from bold", () => {
    expect(apply("**hi**", toggleWrap("**hi**", 2, 4, "*"))).toBe("***hi***");
    expect(apply("*hi*", toggleWrap("*hi*", 1, 3, "*"))).toBe("hi");
  });

  it("puts empty markers around the caret", () => {
    const edit = toggleWrap("ab", 1, 1, "*");
    expect(apply("ab", edit)).toBe("a**b");
    expect(edit.select).toEqual([2, 2]);
  });

  it.each([
    ["bold", "a****b", 3, "**" as const],
    ["italic", "a**b", 2, "*" as const],
  ])("takes empty %s markers around the caret off again", (_, value, caret, marker) => {
    const edit = toggleWrap(value, caret, caret, marker);
    expect(apply(value, edit)).toBe("ab");
    expect(edit.select).toEqual([1, 1]);
  });
});

describe("toggleUnderline", () => {
  it("wraps the selection in underline tags and selects the text inside them", () => {
    const edit = toggleUnderline("say hi", 4, 6);
    expect(apply("say hi", edit)).toBe("say <u>hi</u>");
    expect(edit.select).toEqual([7, 9]);
  });

  it.each([
    ["the text inside the tags", 7, 9],
    ["the text with its tags", 4, 13],
  ])("unwraps a selection that covers %s", (_, start, end) => {
    const value = "say <u>hi</u>";
    const edit = toggleUnderline(value, start, end);
    expect(apply(value, edit)).toBe("say hi");
    expect(edit.select).toEqual([4, 6]);
  });

  it("puts the tags around the caret with the caret between them", () => {
    const edit = toggleUnderline("ab", 1, 1);
    expect(apply("ab", edit)).toBe("a<u></u>b");
    expect(edit.select).toEqual([4, 4]);
  });

  it("wraps a selection that has only one of the tags beside it", () => {
    expect(apply("<u>hi", toggleUnderline("<u>hi", 3, 5))).toBe("<u><u>hi</u>");
  });
});

describe("toggleLink", () => {
  it("unwraps a link around the caret and selects its text", () => {
    const value = "see [docs](https://example.com/a) now";
    const caret = value.indexOf("docs") + 2;
    const edit = toggleLink(value, caret, caret);
    expect(apply(value, edit)).toBe("see docs now");
    expect(edit.select).toEqual([4, 8]);
  });

  it("unwraps a link when the selection lies inside it", () => {
    const value = "see [docs](https://example.com/a) now";
    const start = value.indexOf("docs");
    const edit = toggleLink(value, start, start + 4);
    expect(apply(value, edit)).toBe("see docs now");
    expect(edit.select).toEqual([4, 8]);
  });

  it("turns a selected URL into a link with empty text and the caret between the brackets", () => {
    const value = "open https://example.com/a today";
    const edit = toggleLink(value, 5, 5 + "https://example.com/a".length);
    expect(apply(value, edit)).toBe("open [](https://example.com/a) today");
    expect(edit.select).toEqual([6, 6]);
  });

  it("turns other selected text into a link with the caret in the parentheses", () => {
    const value = "read the guide";
    const edit = toggleLink(value, 9, 14);
    expect(apply(value, edit)).toBe("read the [guide]()");
    expect(edit.select).toEqual([17, 17]);
  });

  it("inserts an empty link with the caret in the parentheses when nothing is selected", () => {
    const edit = toggleLink("ab", 1, 1);
    expect(apply("ab", edit)).toBe("a[]()b");
    expect(edit.select).toEqual([4, 4]);
  });

  it("unwraps only the link around the selection when the line holds two", () => {
    const value = "[one](https://example.com/1) and [two](https://example.com/2)";
    const caret = value.indexOf("two") + 1;
    const edit = toggleLink(value, caret, caret);
    expect(apply(value, edit)).toBe("[one](https://example.com/1) and two");
    expect(edit.select).toEqual([value.indexOf("[two"), value.indexOf("[two") + 3]);
  });

  it("does not look for links on other lines", () => {
    const value = "[one](https://example.com/1)\nplain";
    const caret = value.indexOf("plain");
    expect(apply(value, toggleLink(value, caret, caret))).toBe("[one](https://example.com/1)\n[]()plain");
  });
});

describe("taskBox", () => {
  it.each([
    ["an open todo", "- [ ] a", { from: 2, to: 5 }],
    ["a done todo", "- [x] a", { from: 2, to: 5 }],
    ["an upper-case done todo", "- [X] a", { from: 2, to: 5 }],
    ["an indented todo", "    - [ ] a", { from: 6, to: 9 }],
    ["a todo under a star bullet", "* [ ] a", { from: 2, to: 5 }],
    ["a numbered todo", "1. [ ] a", { from: 3, to: 6 }],
    ["a todo numbered with a parenthesis", "12) [x] a", { from: 4, to: 7 }],
  ])("finds the box of %s", (_, line, expected) => {
    expect(taskBox(line)).toEqual(expected);
  });

  it.each([
    ["a plain line", "buy milk"],
    ["a list item", "- item"],
    ["an empty line", ""],
    ["a box without a bullet", "[ ] a"],
  ])("is null for %s", (_, line) => {
    expect(taskBox(line)).toBeNull();
  });
});

describe("textChange", () => {
  it("is null for equal texts", () => {
    expect(textChange("same", "same")).toBeNull();
    expect(textChange("", "")).toBeNull();
  });

  it.each([
    ["an insertion in the middle", "hello world", "hello big world", { from: 6, to: 6, insert: "big " }],
    ["an insertion at the start", "world", "hello world", { from: 0, to: 0, insert: "hello " }],
    ["an insertion at the end", "hello", "hello world", { from: 5, to: 5, insert: " world" }],
    ["a deletion in the middle", "hello big world", "hello world", { from: 6, to: 10, insert: "" }],
    ["a deletion at the start", "hello world", "world", { from: 0, to: 6, insert: "" }],
    ["a deletion at the end", "hello world", "hello", { from: 5, to: 11, insert: "" }],
    ["a replacement in the middle", "a cat sat", "a dog sat", { from: 2, to: 5, insert: "dog" }],
    ["a replacement of everything", "abc", "xyz", { from: 0, to: 3, insert: "xyz" }],
    ["a text growing from empty", "", "new", { from: 0, to: 0, insert: "new" }],
    ["a text cleared", "old", "", { from: 0, to: 3, insert: "" }],
  ])("gives the smallest range for %s", (_, before, after, expected) => {
    const change = textChange(before, after)!;
    expect(change).toEqual(expected);
    expect(before.slice(0, change.from) + change.insert + before.slice(change.to)).toBe(after);
  });

  it("does not let the common start and end overlap in repeated text", () => {
    const change = textChange("aaa", "aaaa")!;
    expect("aaa".slice(0, change.from) + change.insert + "aaa".slice(change.to)).toBe("aaaa");
    expect(change.to - change.from).toBe(0);
    expect(change.insert).toBe("a");
  });
});

describe("toggleTask", () => {
  it("cycles a line through todo, done and open", () => {
    let value = "buy milk";
    value = apply(value, toggleTask(value, 3, 3));
    expect(value).toBe("- [ ] buy milk");
    value = apply(value, toggleTask(value, 8, 8));
    expect(value).toBe("- [x] buy milk");
    value = apply(value, toggleTask(value, 8, 8));
    expect(value).toBe("- [ ] buy milk");
  });

  it("adds a checkbox to a list item and keeps the caret on the text", () => {
    const edit = toggleTask("a\n  - item\nb", 6, 6);
    expect(apply("a\n  - item\nb", edit)).toBe("a\n  - [ ] item\nb");
    expect(edit.select).toEqual([10, 10]);
  });

  it.each(["1.", "3)"])("cycles a numbered item (%s) through todo, done and open", (marker) => {
    let value = `${marker} buy milk`;
    value = apply(value, toggleTask(value, 5, 5));
    expect(value).toBe(`${marker} [ ] buy milk`);
    value = apply(value, toggleTask(value, 9, 9));
    expect(value).toBe(`${marker} [x] buy milk`);
    value = apply(value, toggleTask(value, 9, 9));
    expect(value).toBe(`${marker} [ ] buy milk`);
  });

  it("changes every non-empty selected line", () => {
    const value = "one\n\ntwo";
    expect(apply(value, toggleTask(value, 0, value.length))).toBe("- [ ] one\n\n- [ ] two");
  });
});
