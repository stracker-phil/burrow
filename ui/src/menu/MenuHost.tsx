import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { returnFocus } from "../overlay/focusFallback";
import { useDismiss } from "../overlay/useDismiss";
import { usePresentValue } from "../motion/motion";
import { textsOf } from "../texts";
import { MenuPanel } from "./MenuPanel";
import { closeMenu, useOpenMenu, type MenuItem, type OpenMenu } from "./menuState";
import type { Placement } from "./placement";

export interface MenuTexts {
  /** The accessible name of a menu opened without one. */
  menu: string;
  /** Shown when a menu's search leaves no row. */
  noMatch: (query: string) => string;
}

const TEXTS: MenuTexts = {
  menu: "Menu",
  noMatch: (query) => `No match for “${query}”`,
};

export interface MenuHostProps {
  texts?: Partial<MenuTexts>;
  /** Whether the menu about to open was asked for from the keyboard; a context menu then starts on its first
   *  row, as a button's menu always does. Never, without it. */
  keyboardOpened?: () => boolean;
}

/** Shows the menu `openMenu` asked for; mounted once per window that has menus. A closed menu fades out. */
export function MenuHost({ texts, keyboardOpened }: MenuHostProps) {
  const { value: menu, leaving } = usePresentValue(useOpenMenu());
  if (!menu) return null;
  return <OpenMenuLayer key={menu.id} menu={menu} leaving={leaving} texts={textsOf(TEXTS, texts)} keyboardOpened={keyboardOpened} />;
}

function placementOf(at: OpenMenu["at"]): Placement {
  if (!(at instanceof HTMLElement)) return { point: at };
  const { left, top, right, bottom } = at.getBoundingClientRect();
  return { below: { left, top, right, bottom } };
}

/** Closes the menu on a scroll outside it, a resize or the window losing focus, as a native menu does. */
function useCloseWithWindow(layer: RefObject<HTMLDivElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onScroll = (e: Event) => {
      if (!(e.target instanceof Node && layer.current?.contains(e.target))) closeMenu();
    };
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("blur", closeMenu);
    window.addEventListener("resize", closeMenu);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("blur", closeMenu);
      window.removeEventListener("resize", closeMenu);
    };
  }, [layer, active]);
}

interface LayerProps {
  menu: OpenMenu;
  leaving: boolean;
  texts: MenuTexts;
  keyboardOpened?: () => boolean;
}

/** The open menu and its submenus, portaled to `<body>` so no area restyles them. */
function OpenMenuLayer({ menu, leaving, texts, keyboardOpened }: LayerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [placement] = useState(() => placementOf(menu.at));
  const [highlight] = useState(() => menu.at instanceof HTMLElement || (keyboardOpened?.() ?? false));
  const openers = useDismiss(ref, {
    kind: "menu",
    opener: menu.opener,
    leaving,
    focusOptions: { preventScroll: true },
    escape: closeMenu,
    // A press on the menu's own button is left to the button, which closes it.
    outside: (event) => !(menu.at instanceof HTMLElement && event.target instanceof Node && menu.at.contains(event.target)) && closeMenu(),
  });
  useCloseWithWindow(ref, !leaving);

  // The focus goes back first, so a sheet the row opens returns it there too.
  const choose = (item: MenuItem) => {
    closeMenu();
    returnFocus(openers, { preventScroll: true });
    item.run?.();
  };

  return createPortal(
    <div ref={ref} className="menu-layer" data-leaving={leaving || undefined} inert={leaving} onContextMenu={(e) => e.preventDefault()}>
      <MenuPanel
        entries={menu.entries}
        label={menu.label ?? texts.menu}
        search={menu.search}
        mono={menu.mono}
        noMatch={texts.noMatch}
        placement={placement}
        highlight={highlight}
        onChoose={choose}
      />
    </div>,
    document.body,
  );
}
