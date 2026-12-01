import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { isTopOverlay, openOverlays, overlayTakesKeys, resetOverlays, useOverlay, useOverlays, type OverlayKind } from "../index";

afterEach(() => {
  resetOverlays();
});

function Probe({ kind, name, active = true }: { kind: OverlayKind; name: string; active?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay(kind, ref, active);
  return (
    <div ref={ref} role="group" aria-label={name}>
      {name}
    </div>
  );
}

function Reader() {
  const overlays = useOverlays();
  return <p>Open: {overlays.length === 0 ? "none" : overlays.map((overlay) => overlay.kind).join(", ")}</p>;
}

const box = (name: string) => screen.getByRole("group", { name });

describe("useOverlay", () => {
  it("registers the overlay's element and kind while mounted", () => {
    render(<Probe kind="popover" name="Menu" />);

    expect(openOverlays()).toHaveLength(1);
    expect(openOverlays()[0].kind).toBe("popover");
    expect(openOverlays()[0].element).toBe(box("Menu"));
  });

  it("forgets the overlay when it unmounts", () => {
    const { unmount } = render(<Probe kind="sheet" name="Sheet" />);

    unmount();

    expect(openOverlays()).toHaveLength(0);
  });

  it("registers nothing while it is not active, and joins when it becomes active", () => {
    const { rerender } = render(<Probe kind="popover" name="Menu" active={false} />);
    expect(openOverlays()).toHaveLength(0);

    rerender(<Probe kind="popover" name="Menu" />);

    expect(openOverlays()).toHaveLength(1);

    rerender(<Probe kind="popover" name="Menu" active={false} />);

    expect(openOverlays()).toHaveLength(0);
  });

  it("lists overlays in the order they opened, oldest first", () => {
    const { rerender } = render(
      <>
        <Probe kind="sheet" name="Sheet" active={false} />
        <Probe kind="popover" name="Menu" />
      </>,
    );

    rerender(
      <>
        <Probe kind="sheet" name="Sheet" />
        <Probe kind="popover" name="Menu" />
      </>,
    );

    expect(openOverlays().map((overlay) => overlay.element)).toEqual([box("Menu"), box("Sheet")]);
  });
});

describe("useOverlays", () => {
  it("renders a reader again when an overlay opens and when it closes", () => {
    const { rerender } = render(
      <>
        <Reader />
        <Probe kind="sheet" name="Sheet" active={false} />
      </>,
    );
    expect(screen.getByText("Open: none")).toBeInTheDocument();

    rerender(
      <>
        <Reader />
        <Probe kind="sheet" name="Sheet" />
      </>,
    );
    expect(screen.getByText("Open: sheet")).toBeInTheDocument();

    rerender(
      <>
        <Reader />
        <Probe kind="sheet" name="Sheet" active={false} />
      </>,
    );
    expect(screen.getByText("Open: none")).toBeInTheDocument();
  });
});

describe("isTopOverlay", () => {
  it("is true for any element while nothing is open", () => {
    render(<div role="group" aria-label="Loose" />);

    expect(isTopOverlay(box("Loose"))).toBe(true);
  });

  it("is true only for the topmost sheet or popover", () => {
    render(
      <>
        <Probe kind="sheet" name="Sheet" />
        <Probe kind="popover" name="Menu" />
      </>,
    );

    expect(isTopOverlay(box("Menu"))).toBe(true);
    expect(isTopOverlay(box("Sheet"))).toBe(false);
  });

  it("does not count floats, even above a sheet", () => {
    render(
      <>
        <Probe kind="sheet" name="Sheet" />
        <Probe kind="float" name="Tip" />
      </>,
    );

    expect(isTopOverlay(box("Sheet"))).toBe(true);
    expect(isTopOverlay(box("Tip"))).toBe(false);
  });
});

describe("overlayTakesKeys", () => {
  it("is false while nothing is open", () => {
    expect(overlayTakesKeys()).toBe(false);
  });

  it("is false with only floats open", () => {
    render(<Probe kind="float" name="Tip" />);

    expect(overlayTakesKeys()).toBe(false);
  });

  it.each<OverlayKind>(["sheet", "popover"])("is true while a %s is open", (kind) => {
    render(<Probe kind={kind} name="Layer" />);

    expect(overlayTakesKeys()).toBe(true);
  });
});

describe("resetOverlays", () => {
  it("empties the list", () => {
    render(
      <>
        <Probe kind="sheet" name="Sheet" />
        <Probe kind="float" name="Tip" />
      </>,
    );

    resetOverlays();

    expect(openOverlays()).toHaveLength(0);
  });
});
