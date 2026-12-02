import { describe, expect, it } from "vitest";
import { scrollRuleProblems } from "../index";

describe("scrollRuleProblems", () => {
  describe("a stylesheet that follows the rule", () => {
    it.each([
      ["a .scroller rule", ".scroller { overflow: auto; }"],
      ["a .scroller--x rule", ".scroller--x { overflow-x: auto; overflow-y: hidden; }"],
      ["a .scroller--bare rule", ".scroller--bare { scrollbar-width: none; }"],
      ["a scroller inside a component", ".sidebar .scroller { overflow-y: scroll; }"],
      ["overflow: hidden", ".card { overflow: hidden; text-overflow: ellipsis; }"],
      ["overflow: visible and clip", ".a { overflow: visible; } .b { overflow-x: clip; }"],
      ["no scrolling at all", ".card { padding: 4px; color: var(--text); }"],
      ["an empty stylesheet", ""],
    ])("reports nothing for %s", (_name, css) => {
      expect(scrollRuleProblems(css)).toEqual([]);
    });

    it("ignores a comment that mentions what is forbidden", () => {
      const css = "/* overflow: auto and ::-webkit-scrollbar are not used */ .card { overflow: hidden; }";

      expect(scrollRuleProblems(css)).toEqual([]);
    });
  });

  describe("what it reports", () => {
    it("a ::-webkit-scrollbar rule", () => {
      const problems = scrollRuleProblems(".list::-webkit-scrollbar { width: 0; }");

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(".list::-webkit-scrollbar");
    });

    it("a ::-webkit-scrollbar rule on a scroller too", () => {
      expect(scrollRuleProblems(".scroller::-webkit-scrollbar-thumb { background: var(--border); }")).toHaveLength(1);
    });

    it.each([
      ["scrollbar-gutter", ".list { scrollbar-gutter: stable; }"],
      ["scrollbar-color", ".list { scrollbar-color: var(--border) transparent; }"],
      ["scrollbar-gutter on a scroller", ".scroller { scrollbar-gutter: stable; }"],
      ["scrollbar-color on a scroller", ".scroller { scrollbar-color: var(--border) transparent; }"],
    ])("%s", (property, css) => {
      const problems = scrollRuleProblems(css);

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(property.split(" ")[0]);
    });

    it.each(["overflow", "overflow-x", "overflow-y"])("%s: overlay", (property) => {
      const problems = scrollRuleProblems(`.list { ${property}: overlay; }`);

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(`${property}: overlay`);
    });

    it("overflow: overlay on a scroller too", () => {
      expect(scrollRuleProblems(".scroller { overflow: overlay; }")).toHaveLength(1);
    });

    it.each([
      ["overflow", "auto"],
      ["overflow", "scroll"],
      ["overflow-x", "auto"],
      ["overflow-x", "scroll"],
      ["overflow-y", "auto"],
      ["overflow-y", "scroll"],
    ])("%s: %s outside the scroller family", (property, value) => {
      const problems = scrollRuleProblems(`.panel { ${property}: ${value}; }`);

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('".panel"');
      expect(problems[0]).toContain(`${property}: ${value}`);
    });

    it("overflow with auto as one of two values", () => {
      expect(scrollRuleProblems(".panel { overflow: hidden auto; }")).toHaveLength(1);
    });

    it("a property or value written in capitals", () => {
      expect(scrollRuleProblems(".panel { OVERFLOW-Y: AUTO; }")).toHaveLength(1);
    });

    it("one problem per declaration", () => {
      expect(scrollRuleProblems(".panel { overflow-x: scroll; overflow-y: auto; }")).toHaveLength(2);
    });

    it("scrollbar-width outside the scroller family", () => {
      const problems = scrollRuleProblems(".panel { scrollbar-width: none; }");

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("scrollbar-width: none");
    });

    it("a selector list with one selector outside the family", () => {
      expect(scrollRuleProblems(".panel, .scroller { overflow: auto; }")).toHaveLength(1);
    });

    it("a class that only starts like a scroller", () => {
      expect(scrollRuleProblems(".scrollerish { overflow: auto; }")).toHaveLength(1);
    });
  });

  describe("at-rules and nesting", () => {
    it("checks rules inside @media", () => {
      const problems = scrollRuleProblems("@media (width < 600px) { .panel { overflow-y: auto; } }");

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('".panel"');
    });

    it("lets a scroller rule inside @media pass", () => {
      expect(scrollRuleProblems("@media (width < 600px) { .scroller { overflow: auto; } }")).toEqual([]);
    });

    it("checks a ::-webkit-scrollbar rule inside @media", () => {
      expect(scrollRuleProblems("@media (width < 600px) { .list::-webkit-scrollbar { display: none; } }")).toHaveLength(1);
    });

    it("checks a nested rule against its own selector", () => {
      expect(scrollRuleProblems(".card { &:hover { overflow: auto; } }")).toHaveLength(1);
    });

    it("keeps checking the rules after an at-rule", () => {
      const css = "@media print { .card { overflow: hidden; } } .panel { overflow: auto; }";

      expect(scrollRuleProblems(css)).toHaveLength(1);
    });
  });

  describe("file", () => {
    const css = ".panel { overflow: auto; } .list::-webkit-scrollbar { width: 0; } .box { scrollbar-gutter: stable; }";

    it("names the file in every problem when given", () => {
      const problems = scrollRuleProblems(css, "ui/src/panel/panel.css");

      expect(problems).toHaveLength(3);
      for (const problem of problems) expect(problem).toContain("ui/src/panel/panel.css");
    });

    it("names no file when none is given", () => {
      const problems = scrollRuleProblems(css);

      expect(problems).toHaveLength(3);
      for (const problem of problems) expect(problem).not.toContain("undefined");
    });
  });
});
