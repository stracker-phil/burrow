import { describe, expect, it } from "vitest";
import { revealIn } from "../index";

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function boxed(box: Box, scroll: { left?: number; top?: number } = {}): HTMLElement {
  const element = document.createElement("div");
  element.getBoundingClientRect = () => ({ ...box, x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top, toJSON: () => ({}) });
  Object.defineProperty(element, "scrollLeft", { value: scroll.left ?? 0, writable: true });
  Object.defineProperty(element, "scrollTop", { value: scroll.top ?? 0, writable: true });
  return element;
}

const BOX: Box = { left: 100, top: 100, right: 300, bottom: 300 };

function reveal(item: Partial<Box>) {
  const scroller = boxed(BOX, { left: 50, top: 50 });
  revealIn(scroller, boxed({ left: 150, top: 150, right: 250, bottom: 250, ...item }));
  return { left: scroller.scrollLeft, top: scroller.scrollTop };
}

describe("revealIn", () => {
  it("scrolls down by the part of the item below the box", () => {
    expect(reveal({ top: 250, bottom: 340 })).toEqual({ left: 50, top: 90 });
  });

  it("scrolls up by the part of the item above the box", () => {
    expect(reveal({ top: 70, bottom: 120 })).toEqual({ left: 50, top: 20 });
  });

  it("scrolls right by the part of the item right of the box", () => {
    expect(reveal({ left: 250, right: 330 })).toEqual({ left: 80, top: 50 });
  });

  it("scrolls left by the part of the item left of the box", () => {
    expect(reveal({ left: 60, right: 150 })).toEqual({ left: 10, top: 50 });
  });

  it("leaves the scroll alone for an item fully inside the box", () => {
    expect(reveal({})).toEqual({ left: 50, top: 50 });
  });

  it("leaves the scroll alone for an item that exactly fills the box", () => {
    expect(reveal({ ...BOX })).toEqual({ left: 50, top: 50 });
  });

  it("shows the start of an item taller than the box", () => {
    expect(reveal({ top: 130, bottom: 500 })).toEqual({ left: 50, top: 80 });
  });

  it("shows the start of an item wider than the box", () => {
    expect(reveal({ left: 130, right: 500 })).toEqual({ left: 80, top: 50 });
  });

  it("scrolls both axes at once", () => {
    expect(reveal({ left: 250, right: 330, top: 70, bottom: 120 })).toEqual({ left: 80, top: 20 });
  });
});
