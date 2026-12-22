import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeMenu,
  confirm,
  ConfirmHost,
  ConfirmSheet,
  installPageKeys,
  MenuHost,
  Modal,
  openMenu,
  openOverlays,
  Popover,
  registerPageCommands,
  resetConfirm,
  resetFocusFallback,
  resetOverlays,
  resetPageCommands,
  setFocusFallback,
  topOverlay,
  useTabTrap,
} from "../index";

afterEach(() => {
  act(() => {
    closeMenu();
    resetConfirm();
  });
  resetOverlays();
  resetPageCommands();
  resetFocusFallback();
});

/** A form sheet with a button that opens a menu, and one that opens a popover. */
function FormSheet({ onClose, dismissOnScrim }: { onClose: () => void; dismissOnScrim?: boolean }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [popover, setPopover] = useState(false);
  return (
    <>
      <Modal label="New project" dismissOnScrim={dismissOnScrim} onClose={onClose}>
        <input aria-label="Name" />
        <button type="button" onClick={(e) => openMenu([{ text: "Blue" }, { text: "Green" }], e.currentTarget, "Color")}>
          Color
        </button>
        <span style={{ position: "relative" }}>
          <button ref={anchor} type="button" onClick={() => setPopover(true)}>
            Due date
          </button>
          {popover && (
            <Popover label="Pick a date" anchor={anchor} onClose={() => setPopover(false)}>
              <button type="button">Today</button>
            </Popover>
          )}
        </span>
      </Modal>
      <MenuHost />
    </>
  );
}

const scrim = () => screen.getByRole("dialog", { name: "New project" }).parentElement!;
const press = (target: Element) => userEvent.pointer({ keys: "[MouseLeft>]", target });

describe("a press on a sheet's scrim", () => {
  it.each([true, false])("closes only the menu above the sheet (dismissOnScrim %s)", async (dismissOnScrim) => {
    const onClose = vi.fn();
    render(<FormSheet onClose={onClose} dismissOnScrim={dismissOnScrim} />);
    await userEvent.click(screen.getByRole("button", { name: "Color" }));

    await press(scrim());

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes only the popover above the sheet", async () => {
    const onClose = vi.fn();
    render(<FormSheet onClose={onClose} dismissOnScrim />);
    await userEvent.click(screen.getByRole("button", { name: "Due date" }));

    await press(scrim());

    expect(screen.queryByRole("dialog", { name: "Pick a date" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes the sheet with dismissOnScrim once nothing lies above it", async () => {
    const onClose = vi.fn();
    render(<FormSheet onClose={onClose} dismissOnScrim />);

    await press(scrim());

    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the focus in the sheet", async () => {
    render(<FormSheet onClose={vi.fn()} />);
    screen.getByRole("textbox", { name: "Name" }).focus();

    const notPrevented = fireEvent.mouseDown(scrim());

    expect(notPrevented).toBe(false);
  });
});

describe("Escape", () => {
  it("is answered once: a sheet that closes at once leaves the page's own Escape alone", () => {
    const cleared = vi.fn();
    function Page() {
      const [open, setOpen] = useState(true);
      return open ? (
        <Modal label="Rename" onClose={() => flushSync(() => setOpen(false))}>
          <input aria-label="Name" />
        </Modal>
      ) : null;
    }
    render(<Page />);
    registerPageCommands([{ id: "clear", title: "Clear Selection", defaultBinding: "Escape", run: cleared }]);
    const uninstall = installPageKeys();

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Name" }), { key: "Escape" });
    uninstall();

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cleared).not.toHaveBeenCalled();
  });

  it("closes a menu that opened over a question, and not the question", async () => {
    render(
      <>
        <ConfirmHost />
        <MenuHost />
      </>,
    );
    let answered = false;
    act(() => void confirm({ title: "Discard the draft?", text: "It is not saved.", action: "Discard" }).then(() => (answered = true)));
    act(() => openMenu([{ text: "Copy" }], { x: 10, y: 10 }, "Edit"));

    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(answered).toBe(false);
  });
});

describe("focus after a sheet closes", () => {
  function Toolbar({ children }: { children: (close: () => void) => ReactNode }) {
    const [open, setOpen] = useState(false);
    const [done, setDone] = useState(false);
    return (
      <>
        <button type="button" disabled={done} onClick={() => setOpen(true)}>
          Archive
        </button>
        {open &&
          children(() => {
            setDone(true);
            setOpen(false);
          })}
      </>
    );
  }

  it("goes to the window's fallback when the opener is still there but disabled", async () => {
    const fallback = vi.fn();
    setFocusFallback(fallback);
    render(
      <Toolbar>
        {(close) => (
          <Modal label="Archive" onClose={close}>
            <button type="button" onClick={close}>
              Archive Now
            </button>
          </Modal>
        )}
      </Toolbar>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Archive" }));

    await userEvent.click(screen.getByRole("button", { name: "Archive Now" }));

    expect(fallback).toHaveBeenCalled();
  });

  it("goes to what opened the first sheet when a second sheet replaced it", async () => {
    render(
      <>
        <button type="button" onClick={() => void confirm({ title: "Delete the list?", text: "Its rows go too.", action: "Delete" })}>
          Delete List
        </button>
        <ConfirmHost />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete List" }));
    act(() => void confirm({ title: "Delete the rows too?", text: "There are three.", action: "Delete Rows" }));

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));

    expect(screen.getByRole("button", { name: "Delete List" })).toHaveFocus();
  });
});

describe("under StrictMode", () => {
  it("leaves the focus on the button a sheet focuses with autoFocus", () => {
    function Page({ open }: { open: boolean }) {
      return (
        <StrictMode>
          <button type="button">Empty</button>
          {open && <ConfirmSheet title="Empty the trash?" text="Twelve notes go." action="Empty Trash" defaultButton="action" onCancel={() => {}} onConfirm={() => {}} />}
        </StrictMode>
      );
    }
    const { rerender } = render(<Page open={false} />);
    screen.getByRole("button", { name: "Empty" }).focus();

    rerender(<Page open />);

    expect(screen.getByRole("button", { name: "Empty Trash" })).toHaveFocus();
  });

  it("registers one overlay per open sheet", () => {
    render(
      <StrictMode>
        <Modal label="Rename" onClose={() => {}}>
          <input aria-label="Name" />
        </Modal>
      </StrictMode>,
    );

    expect(openOverlays()).toHaveLength(1);
  });
});

describe("Tab in a sheet", () => {
  function PanelPage({ sheet }: { sheet: ReactNode }) {
    const root = useRef<HTMLDivElement>(null);
    useTabTrap(root);
    return (
      <div ref={root}>
        <button type="button">Page Button</button>
        {sheet}
      </div>
    );
  }

  it("stays in a sheet portaled out of a trapped panel", async () => {
    render(
      <PanelPage
        sheet={
          <Modal label="Rename" onClose={() => {}}>
            <input aria-label="Name" />
            <button type="button">Save</button>
          </Modal>
        }
      />,
    );
    screen.getByRole("textbox", { name: "Name" }).focus();

    await userEvent.tab();

    expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
  });

  it("goes into the sheet from the page under the scrim", async () => {
    render(
      <>
        <button type="button">Page Button</button>
        <button type="button">Next Page Button</button>
        <Modal label="Rename" onClose={() => {}}>
          <input aria-label="Name" />
          <button type="button">Save</button>
        </Modal>
      </>,
    );
    screen.getByRole("button", { name: "Page Button" }).focus();

    await userEvent.tab();

    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
  });

  it("wraps from the last stop when a control after it takes no Tab", async () => {
    render(
      <Modal label="Theme" onClose={() => {}}>
        <button type="button">Light</button>
        <button type="button">Dark</button>
        <button type="button" tabIndex={-1}>
          Auto
        </button>
      </Modal>,
    );
    screen.getByRole("button", { name: "Dark" }).focus();

    await userEvent.tab();

    expect(screen.getByRole("button", { name: "Light" })).toHaveFocus();
  });

  it("counts editable content as a stop, wrapping from it to the first", async () => {
    render(
      <Modal label="Note" onClose={() => {}}>
        <button type="button">Bold</button>
        <div contentEditable role="textbox" aria-label="Body" suppressContentEditableWarning />
      </Modal>,
    );
    screen.getByRole("textbox", { name: "Body" }).focus();

    await userEvent.tab();

    expect(screen.getByRole("button", { name: "Bold" })).toHaveFocus();
  });
});

describe("topOverlay", () => {
  it("is null while nothing that takes keys is open", () => {
    expect(topOverlay()).toBeNull();
  });

  it("is the newest sheet, popover or menu, which a menu names as its kind", async () => {
    function Page() {
      const [shown, setShown] = useState(false);
      useEffect(() => setShown(true), []);
      return shown ? <FormSheet onClose={() => {}} /> : null;
    }
    render(<Page />);
    expect(topOverlay()?.kind).toBe("sheet");

    await userEvent.click(screen.getByRole("button", { name: "Color" }));

    expect(topOverlay()?.kind).toBe("menu");
    expect(topOverlay()?.element).toContainElement(screen.getByRole("menu"));
  });
});
