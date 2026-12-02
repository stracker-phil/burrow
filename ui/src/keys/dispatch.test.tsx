import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  activatesControl,
  isRecordingTarget,
  isTextInput,
  keyVerdict,
  resetOverlays,
  typingTakesKey,
  useOverlay,
  type KeydownLike,
  type OverlayKind,
} from "../index";

afterEach(() => {
  resetOverlays();
});

const keydown = (key: string, extra: Partial<KeydownLike> = {}): KeydownLike => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

function OverlayProbe({ kind }: { kind: OverlayKind }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay(kind, ref, true);
  return <div ref={ref}>{kind} overlay</div>;
}

const textbox = () => screen.getByRole("textbox");

describe("isTextInput", () => {
  it.each(["text", "search", "number", "email", "password"])("is true for an input of type %s", (type) => {
    const input = document.createElement("input");
    input.type = type;
    expect(isTextInput(input)).toBe(true);
  });

  it.each(["checkbox", "radio", "button", "submit", "reset", "range", "file", "color"])(
    "is false for an input of type %s",
    (type) => {
      const input = document.createElement("input");
      input.type = type;
      expect(isTextInput(input)).toBe(false);
    },
  );

  it("is true for a text area and a select", () => {
    render(
      <>
        <textarea aria-label="Notes" />
        <select aria-label="Fruit">
          <option>Plum</option>
        </select>
      </>,
    );
    expect(isTextInput(screen.getByRole("textbox", { name: "Notes" }))).toBe(true);
    expect(isTextInput(screen.getByRole("combobox", { name: "Fruit" }))).toBe(true);
  });

  it("is true for editable content and for a child inside it", () => {
    render(
      <div contentEditable suppressContentEditableWarning>
        <b>bold</b>
      </div>,
    );
    expect(isTextInput(screen.getByText("bold").parentElement)).toBe(true);
    expect(isTextInput(screen.getByText("bold"))).toBe(true);
  });

  it("is false for a button, a div, nothing, the document and the window", () => {
    render(
      <>
        <button>Save</button>
        <div>Plain</div>
      </>,
    );
    expect(isTextInput(screen.getByRole("button"))).toBe(false);
    expect(isTextInput(screen.getByText("Plain"))).toBe(false);
    expect(isTextInput(null)).toBe(false);
    expect(isTextInput(document)).toBe(false);
    expect(isTextInput(window)).toBe(false);
  });
});

describe("isRecordingTarget", () => {
  it("is true for a recording field and anything inside it", () => {
    render(
      <div data-recording>
        <span>Press a key</span>
      </div>,
    );
    expect(isRecordingTarget(screen.getByText("Press a key").parentElement)).toBe(true);
    expect(isRecordingTarget(screen.getByText("Press a key"))).toBe(true);
  });

  it("is false outside a recording field and for nothing", () => {
    render(<div>Elsewhere</div>);
    expect(isRecordingTarget(screen.getByText("Elsewhere"))).toBe(false);
    expect(isRecordingTarget(null)).toBe(false);
  });
});

describe("typingTakesKey", () => {
  describe("in a text input", () => {
    it.each([
      ["a bare letter", keydown("k")],
      ["Shift+K", keydown("K", { shiftKey: true })],
      ["Alt+K", keydown("k", { altKey: true })],
      ["Enter", keydown("Enter")],
      ["Shift+Escape", keydown("Escape", { shiftKey: true })],
    ])("takes %s", (_name, event) => {
      render(<input aria-label="Name" />);
      expect(typingTakesKey({ ...event, target: textbox() })).toBe(true);
    });

    it.each([
      ["Mod+K", keydown("k", { metaKey: true })],
      ["Ctrl+K", keydown("k", { ctrlKey: true })],
      ["a bare Escape", keydown("Escape")],
      ["a bare modifier press", keydown("Meta", { metaKey: true })],
    ])("leaves %s to the shortcuts", (_name, event) => {
      render(<input aria-label="Name" />);
      expect(typingTakesKey({ ...event, target: textbox() })).toBe(false);
    });
  });

  it("does not take a bare letter on a div or a button", () => {
    render(
      <>
        <div>Plain</div>
        <button>Save</button>
      </>,
    );
    expect(typingTakesKey({ ...keydown("k"), target: screen.getByText("Plain") })).toBe(false);
    expect(typingTakesKey({ ...keydown("k"), target: screen.getByRole("button") })).toBe(false);
  });

  it("takes every key in a recording field, Escape and ⌘ combinations included", () => {
    render(
      <div data-recording>
        <span>Press a key</span>
      </div>,
    );
    const target = screen.getByText("Press a key");
    expect(typingTakesKey({ ...keydown("k", { metaKey: true }), target })).toBe(true);
    expect(typingTakesKey({ ...keydown("Escape"), target })).toBe(true);
  });
});

describe("activatesControl", () => {
  function Controls() {
    return (
      <>
        <button>Save</button>
        <a href="https://example.com">Docs</a>
        <input type="checkbox" aria-label="Agree" />
        <div role="button">Custom button</div>
        <div role="listbox">
          <div role="option">Plum</div>
        </div>
        <div role="menu">
          <div role="menuitem">
            <span>Open</span>
          </div>
        </div>
      </>
    );
  }

  const targets: [string, () => HTMLElement][] = [
    ["a button", () => screen.getByRole("button", { name: "Save" })],
    ["a link with href", () => screen.getByRole("link")],
    ["a checkbox", () => screen.getByRole("checkbox")],
    ["a role=button element", () => screen.getByRole("button", { name: "Custom button" })],
    ["an option", () => screen.getByRole("option")],
    ["a menu item", () => screen.getByRole("menuitem")],
    ["a child of a menu item", () => screen.getByText("Open")],
  ];

  describe.each([
    ["Enter", "Enter"],
    ["Space", " "],
  ])("%s", (_name, key) => {
    it.each(targets)("presses %s", (_label, find) => {
      render(<Controls />);
      expect(activatesControl({ ...keydown(key), target: find() })).toBe(true);
    });
  });

  it.each([
    ["Mod", { metaKey: true }],
    ["Ctrl", { ctrlKey: true }],
    ["Alt", { altKey: true }],
    ["Shift", { shiftKey: true }],
  ])("does not press with %s held", (_name, modifier) => {
    render(<Controls />);
    const target = screen.getByRole("button", { name: "Save" });
    expect(activatesControl({ ...keydown("Enter", modifier), target })).toBe(false);
  });

  it("does not press for other keys", () => {
    render(<Controls />);
    expect(activatesControl({ ...keydown("k"), target: screen.getByRole("button", { name: "Save" }) })).toBe(false);
  });

  it("does not press a link without href, a div or a text input", () => {
    render(
      <>
        <a>Placeholder</a>
        <div>Plain</div>
        <input aria-label="Name" />
      </>,
    );
    expect(activatesControl({ ...keydown("Enter"), target: screen.getByText("Placeholder") })).toBe(false);
    expect(activatesControl({ ...keydown("Enter"), target: screen.getByText("Plain") })).toBe(false);
    expect(activatesControl({ ...keydown("Enter"), target: textbox() })).toBe(false);
  });
});

describe("keyVerdict", () => {
  it("runs a plain key on the page with no overlay open", () => {
    expect(keyVerdict({ ...keydown("k"), target: document.body })).toBe("run");
  });

  it("accepts an event with no target and no options", () => {
    expect(keyVerdict(keydown("k"))).toBe("run");
  });

  it("works with a real KeyboardEvent dispatched on an element", () => {
    render(<button>Save</button>);
    const verdicts: string[] = [];
    document.body.addEventListener("keydown", (event) => verdicts.push(keyVerdict(event)), { once: true });
    screen.getByRole("button").dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
    expect(verdicts).toEqual(["run"]);
  });

  describe("while text is composed", () => {
    it.each([
      ["isComposing is set", { isComposing: true }],
      ["the key code is 229", { keyCode: 229 }],
    ])("passes the key when %s, even for a repeatable command above overlays", (_name, extra) => {
      render(<OverlayProbe kind="sheet" />);
      expect(keyVerdict({ ...keydown("k", extra), target: document.body }, { repeatable: true, aboveOverlays: true })).toBe(
        "pass",
      );
    });
  });

  describe("in a text input", () => {
    it("passes a bare key", () => {
      render(<input aria-label="Name" />);
      expect(keyVerdict({ ...keydown("k"), target: textbox() })).toBe("pass");
    });

    it("runs Mod+K and Escape", () => {
      render(<input aria-label="Name" />);
      expect(keyVerdict({ ...keydown("k", { metaKey: true }), target: textbox() })).toBe("run");
      expect(keyVerdict({ ...keydown("Escape"), target: textbox() })).toBe("run");
    });

    it("passes a repeated bare key", () => {
      render(<input aria-label="Name" />);
      expect(keyVerdict({ ...keydown("k", { repeat: true }), target: textbox() })).toBe("pass");
    });

    it("passes Mod+Backspace for a skipInText command", () => {
      render(<input aria-label="Name" />);
      expect(keyVerdict({ ...keydown("Backspace", { metaKey: true }), target: textbox() }, { skipInText: true })).toBe("pass");
    });

    it("runs Mod+Backspace for a skipInText command outside a text input", () => {
      render(<button>Save</button>);
      expect(keyVerdict({ ...keydown("Backspace", { metaKey: true }), target: screen.getByRole("button") }, { skipInText: true })).toBe("run");
    });
  });

  it("passes every key in a recording field", () => {
    render(
      <div data-recording>
        <span>Press a key</span>
      </div>,
    );
    const target = screen.getByText("Press a key");
    expect(keyVerdict({ ...keydown("k", { metaKey: true }), target })).toBe("pass");
    expect(keyVerdict({ ...keydown("Escape"), target })).toBe("pass");
  });

  describe("on a focused button", () => {
    it("passes Enter, which presses the button", () => {
      render(<button>Save</button>);
      expect(keyVerdict({ ...keydown("Enter"), target: screen.getByRole("button") })).toBe("pass");
    });

    it("runs Mod+Enter", () => {
      render(<button>Save</button>);
      expect(keyVerdict({ ...keydown("Enter", { metaKey: true }), target: screen.getByRole("button") })).toBe("run");
    });
  });

  describe("under overlays", () => {
    it.each<OverlayKind>(["sheet", "popover"])("passes the key while a %s is open", (kind) => {
      render(<OverlayProbe kind={kind} />);
      expect(keyVerdict(keydown("k"))).toBe("pass");
    });

    it.each<OverlayKind>(["sheet", "popover"])("runs it above a %s when the command asks for that", (kind) => {
      render(<OverlayProbe kind={kind} />);
      expect(keyVerdict(keydown("k"), { aboveOverlays: true })).toBe("run");
    });

    it("runs the key while only a float is open", () => {
      render(<OverlayProbe kind="float" />);
      expect(keyVerdict(keydown("k"))).toBe("run");
    });

    it("runs the key again once the overlay unmounts", () => {
      const { unmount } = render(<OverlayProbe kind="sheet" />);
      expect(keyVerdict(keydown("k"))).toBe("pass");
      unmount();
      expect(keyVerdict(keydown("k"))).toBe("run");
    });
  });

  describe("on a held key", () => {
    it("swallows the repeat of a command that runs once per press", () => {
      expect(keyVerdict(keydown("k", { repeat: true }))).toBe("swallow");
    });

    it("runs the repeat of a repeatable command", () => {
      expect(keyVerdict(keydown("k", { repeat: true }), { repeatable: true })).toBe("run");
    });

    it("passes the repeat while an overlay is open", () => {
      render(<OverlayProbe kind="popover" />);
      expect(keyVerdict(keydown("k", { repeat: true }))).toBe("pass");
    });
  });
});
