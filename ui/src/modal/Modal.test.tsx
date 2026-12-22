import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal, openOverlays, resetOverlays, useOverlay, type ModalProps } from "../index";

afterEach(() => {
  resetOverlays();
});

function renderModal(props: Partial<ModalProps> = {}, children?: ReactNode) {
  const onClose = vi.fn();
  render(
    <Modal onClose={onClose} labelledBy="title" {...props}>
      {children ?? (
        <>
          <h2 id="title">Sheet</h2>
          <input aria-label="Name" />
        </>
      )}
    </Modal>,
  );
  return { onClose, scrim: screen.getByRole(props.role ?? "dialog").parentElement! };
}

function Opener({ children, onClose }: { children?: ReactNode; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <button type="button">Elsewhere</button>
      {open && (
        <Modal
          labelledBy="t"
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
        >
          <h2 id="t">Delete it?</h2>
          {children ?? (
            <>
              <button type="button">First</button>
              <button type="button">Last</button>
            </>
          )}
        </Modal>
      )}
    </>
  );
}

const openSheet = () => userEvent.click(screen.getByRole("button", { name: "Open" }));

describe("Modal", () => {
  describe("semantics", () => {
    it("is a dialog by default", () => {
      renderModal();

      expect(screen.getByRole("dialog", { name: "Sheet" })).toHaveAttribute("aria-modal", "true");
    });

    it("is an alertdialog when asked", () => {
      renderModal({ role: "alertdialog" });

      expect(screen.getByRole("alertdialog", { name: "Sheet" })).toBeInTheDocument();
    });

    it("takes its description from the element describedBy names", () => {
      renderModal({ describedBy: "hint" }, <>
        <h2 id="title">Sheet</h2>
        <p id="hint">Nothing is lost.</p>
      </>);

      expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Nothing is lost.");
    });

    it("takes its name from label where it has no visible title", () => {
      renderModal({ labelledBy: undefined, label: "Quick find" }, <input aria-label="Query" />);

      expect(screen.getByRole("dialog", { name: "Quick find" })).toBeInTheDocument();
    });

    it("adds its className to the sheet", () => {
      renderModal({ className: "wide-sheet" });

      expect(screen.getByRole("dialog")).toHaveClass("sheet", "wide-sheet");
    });
  });

  describe("attributes", () => {
    it("puts the data attributes it is given on the sheet", () => {
      renderModal({ attributes: { "data-sheet": "rename" } });

      expect(screen.getByRole("dialog")).toHaveAttribute("data-sheet", "rename");
    });
  });

  describe("variant", () => {
    it("is the padded sheet by default", () => {
      renderModal();

      const sheet = screen.getByRole("dialog");
      expect(sheet).toHaveClass("sheet");
      expect(sheet).not.toHaveClass("sheet--panel");
      expect(sheet).not.toHaveClass("sheet--bare");
    });

    it.each([
      ["panel", "sheet--panel", "sheet--bare"],
      ["bare", "sheet--bare", "sheet--panel"],
    ] as const)("adds the %s modifier for variant %s", (variant, added, other) => {
      renderModal({ variant });

      const sheet = screen.getByRole("dialog");
      expect(sheet).toHaveClass("sheet", added);
      expect(sheet).not.toHaveClass(other);
    });

    it.each(["sheet", "panel", "bare"] as const)("still closes on Escape for variant %s", async (variant) => {
      const { onClose } = renderModal({ variant });

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
    });
  });

  describe("focus", () => {
    it("moves focus to its first control when it opens", async () => {
      render(<Opener />);

      await openSheet();

      expect(screen.getByRole("dialog", { name: "Delete it?" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "First" })).toHaveFocus();
    });

    it("moves focus to the sheet itself when it has no control", async () => {
      render(<Opener><p>Only text</p></Opener>);

      await openSheet();

      expect(screen.getByRole("dialog")).toHaveFocus();
    });

    it("leaves focus on a child that took it with autoFocus", async () => {
      render(
        <Opener>
          <button type="button">First</button>
          <input aria-label="Name" autoFocus />
        </Opener>,
      );

      await openSheet();

      expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
    });

    it("returns focus to the button that opened it when it closes", async () => {
      render(<Opener />);
      await openSheet();

      await userEvent.keyboard("{Escape}");

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
    });

    it("keeps focus where the close action moved it on purpose", async () => {
      render(<Opener onClose={() => screen.getByRole("button", { name: "Elsewhere" }).focus()} />);
      await openSheet();

      await userEvent.keyboard("{Escape}");

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
    });

    it("keeps Tab inside, wrapping from the last control to the first and back", async () => {
      render(<Opener />);
      await openSheet();

      await userEvent.tab();
      expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
      await userEvent.tab();
      expect(screen.getByRole("button", { name: "First" })).toHaveFocus();
      await userEvent.tab({ shift: true });
      expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();
    });
  });

  describe("Escape", () => {
    it.each([false, true])("closes with dismissOnScrim %s", async (dismissOnScrim) => {
      const { onClose } = renderModal({ dismissOnScrim });

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
    });

    it("does nothing while an input method is composing", () => {
      const { onClose } = renderModal();

      fireEvent.keyDown(screen.getByRole("textbox", { name: "Name" }), { key: "Escape", isComposing: true });

      expect(onClose).not.toHaveBeenCalled();
    });

    it("does nothing from inside a field that is recording a key combination", async () => {
      const { onClose } = renderModal(
        {},
        <>
          <h2 id="title">Sheet</h2>
          <div data-recording="">
            <input aria-label="Shortcut" />
          </div>
        </>,
      );
      await userEvent.click(screen.getByRole("textbox", { name: "Shortcut" }));

      await userEvent.keyboard("{Escape}");

      expect(onClose).not.toHaveBeenCalled();
    });

    describe("with several overlays open", () => {
      function TwoSheets() {
        const [oldest, setOldest] = useState(true);
        const [newest, setNewest] = useState(true);
        return (
          <>
            {oldest && (
              <Modal labelledBy="a" onClose={() => setOldest(false)}>
                <h2 id="a">Oldest sheet</h2>
              </Modal>
            )}
            {newest && (
              <Modal labelledBy="b" onClose={() => setNewest(false)}>
                <h2 id="b">Newest sheet</h2>
              </Modal>
            )}
          </>
        );
      }

      function Popover() {
        const ref = useRef<HTMLDivElement>(null);
        useOverlay("popover", ref);
        return <div ref={ref}>Popover</div>;
      }

      function SheetWithPopover() {
        const [sheet, setSheet] = useState(true);
        const [popover, setPopover] = useState(true);
        return (
          <>
            {sheet && (
              <Modal labelledBy="s" onClose={() => setSheet(false)}>
                <h2 id="s">Sheet</h2>
              </Modal>
            )}
            {popover && <Popover />}
            <button type="button" onClick={() => setPopover(false)}>
              Close popover
            </button>
          </>
        );
      }

      it("closes only the newest sheet, then the other on the next Escape", async () => {
        render(<TwoSheets />);
        expect(screen.getAllByRole("dialog")).toHaveLength(2);

        await userEvent.keyboard("{Escape}");

        expect(screen.queryByRole("dialog", { name: "Newest sheet" })).not.toBeInTheDocument();
        expect(screen.getByRole("dialog", { name: "Oldest sheet" })).toBeInTheDocument();
        await userEvent.keyboard("{Escape}");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      it("leaves the sheet open while a popover is registered above it", async () => {
        render(<SheetWithPopover />);

        await userEvent.keyboard("{Escape}");

        expect(screen.getByRole("dialog", { name: "Sheet" })).toBeInTheDocument();
      });

      it("closes the sheet on Escape once the popover is gone", async () => {
        render(<SheetWithPopover />);
        await userEvent.click(screen.getByRole("button", { name: "Close popover" }));

        await userEvent.keyboard("{Escape}");

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });
  });

  describe("scrim", () => {
    it("stays open when the scrim is pressed by default", async () => {
      const { onClose, scrim } = renderModal();

      await userEvent.pointer({ keys: "[MouseLeft>]", target: scrim });

      expect(onClose).not.toHaveBeenCalled();
    });

    it("closes when the scrim is pressed with dismissOnScrim", async () => {
      const { onClose, scrim } = renderModal({ dismissOnScrim: true });

      await userEvent.pointer({ keys: "[MouseLeft>]", target: scrim });

      expect(onClose).toHaveBeenCalled();
    });

    it("stays open when the scrim is pressed with dismissOnScrim off", async () => {
      const { onClose, scrim } = renderModal({ dismissOnScrim: false });

      await userEvent.pointer({ keys: "[MouseLeft>]", target: scrim });

      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog", { name: "Sheet" })).toBeInTheDocument();
    });

    it.each([true, false])("stays open when the sheet itself is pressed with dismissOnScrim %s", async (dismissOnScrim) => {
      const { onClose } = renderModal({ dismissOnScrim });

      await userEvent.click(screen.getByRole("textbox", { name: "Name" }));
      await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("dialog") });

      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe("leaving", () => {
    function Leaving({ open, leaving, onClose, onCloseBelow }: { open: boolean; leaving: boolean; onClose: () => void; onCloseBelow?: () => void }) {
      return (
        <>
          <button type="button">Open</button>
          {onCloseBelow && (
            <Modal label="Below" onClose={onCloseBelow}>
              <p>Underneath</p>
            </Modal>
          )}
          {open && (
            <Modal label="Fading" leaving={leaving} onClose={onClose}>
              <button type="button">First</button>
            </Modal>
          )}
        </>
      );
    }

    const fading = () => screen.getByRole("dialog", { name: "Fading", hidden: true });

    it("is not marked while it is open", () => {
      render(<Leaving open leaving={false} onClose={() => {}} />);

      expect(fading().parentElement).not.toHaveAttribute("data-leaving");
      expect(fading().parentElement).not.toHaveAttribute("inert");
    });

    it("marks its root as leaving and inert", () => {
      const { rerender } = render(<Leaving open leaving={false} onClose={() => {}} />);

      rerender(<Leaving open leaving onClose={() => {}} />);

      expect(fading().parentElement).toHaveAttribute("data-leaving");
      expect(fading().parentElement).toHaveAttribute("inert");
    });

    it("does not close on Escape", async () => {
      const onClose = vi.fn();
      const { rerender } = render(<Leaving open leaving={false} onClose={onClose} />);
      rerender(<Leaving open leaving onClose={onClose} />);

      await userEvent.keyboard("{Escape}");

      expect(onClose).not.toHaveBeenCalled();
    });

    it("does not close when the scrim is pressed", () => {
      const onClose = vi.fn();
      const { rerender } = render(<Leaving open leaving={false} onClose={onClose} />);
      rerender(<Leaving open leaving onClose={onClose} />);

      fireEvent.mouseDown(fading().parentElement!);

      expect(onClose).not.toHaveBeenCalled();
    });

    it("closes again on Escape when it stops leaving", async () => {
      const onClose = vi.fn();
      const { rerender } = render(<Leaving open leaving onClose={onClose} />);
      rerender(<Leaving open leaving={false} onClose={onClose} />);

      await userEvent.keyboard("{Escape}");

      expect(onClose).toHaveBeenCalled();
    });

    it("returns the focus to the element that had it before it opened as soon as it starts leaving", () => {
      const { rerender } = render(<Leaving open={false} leaving={false} onClose={() => {}} />);
      screen.getByRole("button", { name: "Open" }).focus();
      rerender(<Leaving open leaving={false} onClose={() => {}} />);
      expect(screen.getByRole("button", { name: "First" })).toHaveFocus();

      rerender(<Leaving open leaving onClose={() => {}} />);

      expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
    });

    it("lets the sheet under it answer Escape", async () => {
      const onClose = vi.fn();
      const onCloseBelow = vi.fn();
      const { rerender } = render(<Leaving open leaving={false} onClose={onClose} onCloseBelow={onCloseBelow} />);
      rerender(<Leaving open leaving onClose={onClose} onCloseBelow={onCloseBelow} />);

      await userEvent.keyboard("{Escape}");

      expect(onCloseBelow).toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("leaves the overlay stack while it fades", () => {
      const { rerender } = render(<Leaving open leaving={false} onClose={() => {}} />);
      expect(openOverlays()).toHaveLength(1);

      rerender(<Leaving open leaving onClose={() => {}} />);

      expect(openOverlays()).toHaveLength(0);
    });
  });

  describe("overlay registry", () => {
    it("registers a sheet overlay while open and none after it unmounts", () => {
      const onClose = vi.fn();
      const { unmount } = render(
        <Modal onClose={onClose} label="Sheet">
          <p>Body</p>
        </Modal>,
      );

      expect(openOverlays().map((overlay) => overlay.kind)).toEqual(["sheet"]);
      expect(openOverlays()[0].element).toBe(screen.getByRole("dialog"));

      unmount();

      expect(openOverlays()).toHaveLength(0);
    });
  });
});
