// @vitest-environment node
import { describe, expect, it } from "vitest";
import { movedControls } from "../playground/check/moved";

describe("movedControls", () => {
  it("lists nothing when every box is the same", () => {
    const boxes = { "0": "10,20,80,24", "1": "10,60,80,24" };

    expect(movedControls(boxes, { ...boxes })).toEqual([]);
  });

  it("lists a changed control with its probe index and both boxes", () => {
    const before = { "0": "10,20,80,24", "1": "10,60,80,24" };
    const after = { "0": "10,20,80,24", "1": "10,64,80,24" };

    expect(movedControls(before, after)).toEqual(["#1 10,60,80,24 → 10,64,80,24"]);
  });

  it("lists every changed control and skips the unchanged ones", () => {
    const before = { "0": "0,0,50,20", "1": "0,30,50,20", "2": "0,60,50,20" };
    const after = { "0": "4,0,50,20", "1": "0,30,50,20", "2": "0,60,70,20" };

    expect(movedControls(before, after)).toEqual([
      "#0 0,0,50,20 → 4,0,50,20",
      "#2 0,60,50,20 → 0,60,70,20",
    ]);
  });

  it("does not list a control that left the page", () => {
    expect(movedControls({ "0": "0,0,50,20", "1": "0,30,50,20" }, { "0": "0,0,50,20" })).toEqual([]);
  });

  it("does not list a control that only appears after", () => {
    expect(movedControls({ "0": "0,0,50,20" }, { "0": "0,0,50,20", "1": "0,30,50,20" })).toEqual([]);
  });
});
