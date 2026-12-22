import { render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useListGlide } from "../index";

const ROW_HEIGHT = 40;

/** Extra px a row shows below its slot, as text that wraps or a row above that grew would move it. */
let nudged: Record<string, number>;
let animate: ReturnType<typeof vi.fn>;

/** A row's box follows its place among its siblings, so the page shows the order React last committed. */
function placeRows() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const key = this.dataset.glide;
    if (key === undefined) return { top: 0, bottom: 1000, height: 1000 } as DOMRect;
    const top = [...this.parentElement!.children].indexOf(this) * ROW_HEIGHT + (nudged[key] ?? 0);
    return { top, bottom: top + ROW_HEIGHT, height: ROW_HEIGHT } as DOMRect;
  });
}

function Stack({ order, watch }: { order: string[]; watch: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  useListGlide(list, { rows: watch ? order.join(",") : undefined });
  return (
    <div ref={list}>
      {order.map((key) => (
        <div key={key} data-glide={key}>
          {key}
        </div>
      ))}
    </div>
  );
}

/** The keys of the rows that started a glide, with the offset each starts from. */
function glided(): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [index, call] of animate.mock.calls.entries()) {
    const row = animate.mock.contexts[index] as HTMLElement;
    result[row.dataset.glide!] = (call[0] as Keyframe[])[0].transform as string;
  }
  return result;
}

beforeEach(() => {
  nudged = {};
  animate = vi.fn(() => ({ playState: "running", cancel: () => {} }));
  Object.defineProperty(HTMLElement.prototype, "animate", { value: animate, configurable: true, writable: true });
  document.documentElement.style.setProperty("--motion-slow", "200ms");
  placeRows();
});

afterEach(() => {
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  document.documentElement.style.removeProperty("--motion-slow");
});

describe("useListGlide with rows", () => {
  it("glides rows that swapped from where the page showed them before the change", () => {
    const { rerender } = render(<Stack order={["ann", "ben", "cleo"]} watch />);

    rerender(<Stack order={["ben", "ann", "cleo"]} watch />);

    expect(glided()).toEqual({ ann: "translateY(-40px)", ben: "translateY(40px)" });
  });

  it("measures nothing while the rows stay the same, so a render with a moved row starts no glide", () => {
    const { rerender } = render(<Stack order={["ann", "ben"]} watch />);
    nudged.ben = 15;

    rerender(<Stack order={["ann", "ben"]} watch />);

    expect(glided()).toEqual({});
  });

  it("measures on every render without rows", () => {
    const { rerender } = render(<Stack order={["ann", "ben"]} watch={false} />);
    nudged.ben = 15;

    rerender(<Stack order={["ann", "ben"]} watch={false} />);

    expect(glided()).toEqual({ ben: "translateY(-15px)" });
  });

  it("re-renders a host of 500 rows 200 times within a bound", () => {
    const order = Array.from({ length: 500 }, (_, i) => `row-${i}`);
    const { rerender } = render(<Stack order={order} watch />);
    const started = performance.now();

    for (let i = 0; i < 200; i++) rerender(<Stack order={order} watch />);

    // About 0.6 s on an idle Mac; room for the full suite's load.
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
