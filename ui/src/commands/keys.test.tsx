import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  handlePageKeydown,
  installPageKeys,
  pageCommandForKey,
  registerPageCommands,
  registerPageScope,
  resetOverlays,
  resetPageCommands,
  setBindingOverrides,
  useOverlay,
  type KeyLike,
  type OverlayKind,
  type PageCommand,
  type PageKeydown,
} from "../index";

let removeKeys: () => void;
const onDocument = vi.fn();

beforeEach(() => {
  resetPageCommands();
  resetOverlays();
  onDocument.mockClear();
  document.addEventListener("keydown", onDocument);
  removeKeys = installPageKeys();
});

afterEach(() => {
  removeKeys();
  document.removeEventListener("keydown", onDocument);
  resetOverlays();
});

const command = (id: string, extra: Partial<PageCommand> = {}): PageCommand => ({
  id,
  title: `Title of ${id}`,
  run: () => {},
  ...extra,
});

const keyLike = (key: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function OverlayProbe({ kind }: { kind: OverlayKind }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlay(kind, ref, true);
  return <div ref={ref}>{kind} overlay</div>;
}

const mod = { metaKey: true };

describe("pageCommandForKey", () => {
  it("needs the exact chord, so extra or missing modifiers do not match", () => {
    const run = command("sketch.open", { defaultBinding: "Mod+K" });
    registerPageCommands([run]);
    expect(pageCommandForKey(keyLike("k", mod))).toBe(run);
    expect(pageCommandForKey(keyLike("k", { metaKey: true, shiftKey: true }))).toBeNull();
    expect(pageCommandForKey(keyLike("k", { metaKey: true, altKey: true }))).toBeNull();
    expect(pageCommandForKey(keyLike("k"))).toBeNull();
  });

  it("answers a rebound command with the new key and not the default", () => {
    const run = command("sketch.open", { defaultBinding: "Mod+K" });
    registerPageCommands([run]);
    setBindingOverrides({ "sketch.open": "Mod+J" });
    expect(pageCommandForKey(keyLike("j", mod))).toBe(run);
    expect(pageCommandForKey(keyLike("k", mod))).toBeNull();
  });

  it("answers the key with the earlier owner's command once a newer registration of the id is taken out", () => {
    const first = command("pane.close", { defaultBinding: "Mod+W" });
    registerPageCommands([first]);
    const unregister = registerPageCommands([command("pane.close", { defaultBinding: "Mod+W" })]);
    unregister();
    expect(pageCommandForKey(keyLike("w", mod))).toBe(first);
  });

  it("follows a newer registration's default key while it covers the earlier one", () => {
    registerPageCommands([command("pane.close", { defaultBinding: "Mod+W" })]);
    const newer = command("pane.close", { defaultBinding: "Mod+Shift+W" });
    registerPageCommands([newer]);
    expect(pageCommandForKey(keyLike("w", mod))).toBeNull();
    expect(pageCommandForKey(keyLike("W", { metaKey: true, shiftKey: true }))).toBe(newer);
  });

  it("answers a key set again after an override was taken back", () => {
    const run = command("sketch.open", { defaultBinding: "Mod+K" });
    registerPageCommands([run]);
    setBindingOverrides({ "sketch.open": "Mod+J" });
    setBindingOverrides({});
    expect(pageCommandForKey(keyLike("k", mod))).toBe(run);
    expect(pageCommandForKey(keyLike("j", mod))).toBeNull();
  });

  it("answers no key for a command whose override is null", () => {
    registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K" })]);
    setBindingOverrides({ "sketch.open": null });
    expect(pageCommandForKey(keyLike("k", mod))).toBeNull();
  });

  it("answers nothing while the command's when is false", () => {
    let allowed = false;
    const run = command("sketch.open", { defaultBinding: "Mod+K", when: () => allowed });
    registerPageCommands([run]);
    expect(pageCommandForKey(keyLike("k", mod))).toBeNull();
    allowed = true;
    expect(pageCommandForKey(keyLike("k", mod))).toBe(run);
  });

  it("answers nothing while the command's scope is inactive", () => {
    let shown = false;
    registerPageScope({ id: "canvas", label: "Canvas", isActive: () => shown });
    const run = command("sketch.open", { scope: "canvas", defaultBinding: "Mod+K" });
    registerPageCommands([run]);
    expect(pageCommandForKey(keyLike("k", mod))).toBeNull();
    shown = true;
    expect(pageCommandForKey(keyLike("k", mod))).toBe(run);
  });

  describe("when two commands share a key", () => {
    let innerActive: boolean;
    let innerAllowed: boolean;
    let outer: PageCommand;
    let inner: PageCommand;

    beforeEach(() => {
      innerActive = true;
      innerAllowed = true;
      registerPageScope({ id: "canvas", label: "Canvas", isActive: () => true });
      registerPageScope({ id: "layer", parent: "canvas", label: "Layer", isActive: () => innerActive });
      inner = command("layer.open", { scope: "layer", defaultBinding: "Mod+K", when: () => innerAllowed });
      outer = command("canvas.open", { scope: "canvas", defaultBinding: "Mod+K" });
      registerPageCommands([inner, outer]);
    });

    it("lets the command of the deeper active scope win", () => {
      expect(pageCommandForKey(keyLike("k", mod))).toBe(inner);
    });

    it("lets the outer command win while the deeper scope is inactive", () => {
      innerActive = false;
      expect(pageCommandForKey(keyLike("k", mod))).toBe(outer);
    });

    it("lets the outer command win while the deeper command is disabled", () => {
      innerAllowed = false;
      expect(pageCommandForKey(keyLike("k", mod))).toBe(outer);
    });

    it("lets a scoped command win over one without a scope, whatever the order", () => {
      const everywhere = command("app.open", { defaultBinding: "Mod+K" });
      resetPageCommands();
      registerPageScope({ id: "canvas", label: "Canvas", isActive: () => true });
      const scoped = command("canvas.open", { scope: "canvas", defaultBinding: "Mod+K" });
      registerPageCommands([scoped, everywhere]);
      expect(pageCommandForKey(keyLike("k", mod))).toBe(scoped);
    });
  });

  it("answers nothing for a bare modifier press", () => {
    registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K" })]);
    expect(pageCommandForKey(keyLike("Meta", mod))).toBeNull();
  });

  describe("a fallback", () => {
    let ownerAllowed: boolean;
    let owner: PageCommand;
    let fallback: PageCommand;

    beforeEach(() => {
      ownerAllowed = true;
      owner = command("sketch.rename", { defaultBinding: "Mod+K", when: () => ownerAllowed });
      fallback = command("sketch.rename.any", { fallbackFor: "sketch.rename" });
      registerPageCommands([owner, fallback]);
    });

    it("is not found while its owner is enabled", () => {
      expect(pageCommandForKey(keyLike("k", mod))).toBe(owner);
    });

    it("is found while its owner is disabled", () => {
      ownerAllowed = false;
      expect(pageCommandForKey(keyLike("k", mod))).toBe(fallback);
    });

    it("is found while its owner's scope is inactive", () => {
      let shown = true;
      registerPageScope({ id: "canvas", label: "Canvas", isActive: () => shown });
      registerPageCommands([command("sketch.rename", { scope: "canvas", defaultBinding: "Mod+K" })]);
      shown = false;
      expect(pageCommandForKey(keyLike("k", mod))).toBe(fallback);
    });

    it("answers the key the owner is rebound to", () => {
      ownerAllowed = false;
      setBindingOverrides({ "sketch.rename": "Mod+J" });
      expect(pageCommandForKey(keyLike("j", mod))).toBe(fallback);
      expect(pageCommandForKey(keyLike("k", mod))).toBeNull();
    });

    it("is found for nothing when its owner is not registered", () => {
      resetPageCommands();
      registerPageCommands([fallback]);
      expect(pageCommandForKey(keyLike("k", mod))).toBeNull();
    });

    it("is not found when its own when is false", () => {
      ownerAllowed = false;
      registerPageCommands([command("sketch.rename.any", { fallbackFor: "sketch.rename", when: () => false })]);
      expect(pageCommandForKey(keyLike("k", mod))).toBeNull();
    });
  });

  describe("a skipInText command", () => {
    it("is not found when the target is a text field", () => {
      registerPageCommands([command("sketch.delete", { defaultBinding: "Mod+Backspace", skipInText: true })]);
      render(<input aria-label="Name" />);
      expect(pageCommandForKey({ ...keyLike("Backspace", mod), target: screen.getByRole("textbox") })).toBeNull();
    });

    it("is found elsewhere", () => {
      const run = command("sketch.delete", { defaultBinding: "Mod+Backspace", skipInText: true });
      registerPageCommands([run]);
      render(<button>Save</button>);
      expect(pageCommandForKey({ ...keyLike("Backspace", mod), target: screen.getByRole("button") })).toBe(run);
    });

    it("leaves another command on the same key to answer in a text field", () => {
      const other = command("sketch.select", { defaultBinding: "Mod+Backspace" });
      registerPageCommands([command("sketch.delete", { defaultBinding: "Mod+Backspace", skipInText: true }), other]);
      render(<input aria-label="Name" />);
      expect(pageCommandForKey({ ...keyLike("Backspace", mod), target: screen.getByRole("textbox") })).toBe(other);
    });
  });
});

describe("the window's keydown handling", () => {
  it("runs a matching command once, prevents the key and keeps it from other listeners", () => {
    const run = vi.fn();
    registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
    const event = press("k", mod);
    expect(run).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(onDocument).not.toHaveBeenCalled();
  });

  it("leaves an unbound key alone and lets it propagate", () => {
    const run = vi.fn();
    registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
    const event = press("j", mod);
    expect(run).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(onDocument).toHaveBeenCalledTimes(1);
  });

  it("no longer runs commands once the remover was called", () => {
    const run = vi.fn();
    registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
    removeKeys();
    const event = press("k", mod);
    expect(run).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  describe("on a held key", () => {
    it("takes the repeat of a command that runs once per press without running it", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
      const event = press("k", { ...mod, repeat: true });
      expect(run).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(true);
    });

    it("runs the repeat of a repeatable command", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.zoom", { defaultBinding: "Mod+K", repeatable: true, run })]);
      const event = press("k", { ...mod, repeat: true });
      expect(run).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe("where the focused element keeps keys", () => {
    it("passes a plain key typed in a text field", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.jump", { defaultBinding: "J", run })]);
      render(<input aria-label="Name" />);
      const event = press("j", {}, screen.getByRole("textbox"));
      expect(run).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it("runs a ⌘ combination in a text field", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
      render(<input aria-label="Name" />);
      const event = press("k", mod, screen.getByRole("textbox"));
      expect(run).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it("passes every key in a field that records a shortcut", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
      render(
        <div data-recording>
          <span>Press a key</span>
        </div>,
      );
      const event = press("k", mod, screen.getByText("Press a key"));
      expect(run).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it("passes a ⌘ combination in a text field for a skipInText command", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.delete", { defaultBinding: "Mod+Backspace", skipInText: true, run })]);
      render(<input aria-label="Name" />);
      const event = press("Backspace", mod, screen.getByRole("textbox"));
      expect(run).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it("runs a skipInText command outside a text field", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.delete", { defaultBinding: "Mod+Backspace", skipInText: true, run })]);
      const event = press("Backspace", mod);
      expect(run).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it.each([
      ["Enter", "Enter", "Enter"],
      ["Space", " ", "Space"],
    ])("passes %s on a focused button", (_name, key, binding) => {
      const run = vi.fn();
      registerPageCommands([command("sketch.confirm", { defaultBinding: binding, run })]);
      render(<button>Save</button>);
      const event = press(key, {}, screen.getByRole("button"));
      expect(run).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });
  });

  describe("while text is composed", () => {
    function handled(extra: Partial<PageKeydown>) {
      const preventDefault = vi.fn();
      handlePageKeydown({ ...keyLike("k", mod), preventDefault, stopPropagation: () => {}, ...extra });
      return preventDefault;
    }

    it.each([
      ["isComposing is set", { isComposing: true }],
      ["the key code is 229", { keyCode: 229 }],
    ])("passes the key when %s", (_name, extra) => {
      const run = vi.fn();
      registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
      const preventDefault = handled(extra);
      expect(run).not.toHaveBeenCalled();
      expect(preventDefault).not.toHaveBeenCalled();
    });

    it("runs the command for the same key when nothing is composed", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
      const preventDefault = handled({});
      expect(run).toHaveBeenCalledTimes(1);
      expect(preventDefault).toHaveBeenCalled();
    });
  });

  describe("under an open overlay", () => {
    it.each<OverlayKind>(["sheet", "popover"])("passes the key while a %s is open", (kind) => {
      const run = vi.fn();
      registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
      render(<OverlayProbe kind={kind} />);
      const event = press("k", mod);
      expect(run).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    });

    it.each<OverlayKind>(["sheet", "popover"])("runs an aboveOverlays command while a %s is open", (kind) => {
      const run = vi.fn();
      registerPageCommands([command("sketch.undo", { defaultBinding: "Mod+K", aboveOverlays: true, run })]);
      render(<OverlayProbe kind={kind} />);
      const event = press("k", mod);
      expect(run).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it("does not let a float block the key", () => {
      const run = vi.fn();
      registerPageCommands([command("sketch.open", { defaultBinding: "Mod+K", run })]);
      render(<OverlayProbe kind="float" />);
      press("k", mod);
      expect(run).toHaveBeenCalledTimes(1);
    });
  });
});
