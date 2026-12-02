import { afterEach, describe, expect, it } from "vitest";
import { installNativeMenuGuard } from "../index";

let uninstall: (() => void) | undefined;

function fire(target: Element): MouseEvent {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function mount(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  return host;
}

describe("installNativeMenuGuard", () => {
  afterEach(() => {
    uninstall?.();
    uninstall = undefined;
    document.body.innerHTML = "";
  });

  it("prevents the native menu on a plain element", () => {
    uninstall = installNativeMenuGuard();
    const host = mount("<div id='plain'></div>");

    expect(fire(host.querySelector("#plain")!).defaultPrevented).toBe(true);
  });

  it.each([
    ["an input", "<input id='t' />"],
    ["a textarea", "<textarea id='t'></textarea>"],
    ["a contenteditable child", "<div contenteditable='true'><span id='t'>x</span></div>"],
    ["an empty contenteditable attribute", "<div contenteditable=''><span id='t'>x</span></div>"],
  ])("keeps the native menu on %s", (_name, html) => {
    uninstall = installNativeMenuGuard();
    const host = mount(html);

    expect(fire(host.querySelector("#t")!).defaultPrevented).toBe(false);
  });

  it("keeps the native menu on an element the extra selector matches, children included", () => {
    uninstall = installNativeMenuGuard(document, ".code-editor");
    const host = mount("<div class='code-editor'><span id='inside'>x</span></div><div id='plain'></div>");

    expect(fire(host.querySelector("#inside")!).defaultPrevented).toBe(false);
    expect(fire(host.querySelector("#plain")!).defaultPrevented).toBe(true);
  });

  it("still keeps the native menu on an input when an extra selector is given", () => {
    uninstall = installNativeMenuGuard(document, ".code-editor");
    const host = mount("<input id='t' />");

    expect(fire(host.querySelector("#t")!).defaultPrevented).toBe(false);
  });

  it("leaves an event that something else prevented prevented", () => {
    uninstall = installNativeMenuGuard();
    const host = mount("<div id='plain'></div>");
    const target = host.querySelector("#plain")!;
    target.addEventListener("contextmenu", (e) => e.preventDefault());

    expect(fire(target).defaultPrevented).toBe(true);
  });

  it("stops preventing the native menu after uninstall", () => {
    installNativeMenuGuard()();
    const host = mount("<div id='plain'></div>");

    expect(fire(host.querySelector("#plain")!).defaultPrevented).toBe(false);
  });
});
