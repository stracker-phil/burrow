import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, Fragment, type ReactElement } from "react";
import { MenuHost } from "../menu/MenuHost";

/** The part of `userEvent` (the direct API or `userEvent.setup()`) the driver uses. */
export interface PopUpUser {
  click: (element: Element) => Promise<unknown>;
  keyboard: (keys: string) => Promise<unknown>;
}

export interface PopUpOptions {
  /** The test's `userEvent.setup()`; the direct API without it. */
  user?: PopUpUser;
  /** Where the button is, when the name occurs more than once. */
  inside?: HTMLElement;
}

/** `ui` beside the `MenuHost` that shows its pop-up buttons' menus, for a page rendered without `WindowRoot`. */
export function withMenus(ui: ReactElement): ReactElement {
  return createElement(Fragment, null, ui, createElement(MenuHost));
}

/** The `PopUpButton` with this accessible name. */
export function popUpButton(name: string | RegExp, { inside }: PopUpOptions = {}): HTMLElement {
  return (inside ? within(inside) : screen).getByRole("button", { name });
}

/** The choice the pop-up button shows; "" while it shows its placeholder. */
export function popUpValue(name: string | RegExp, options: PopUpOptions = {}): string {
  const shown = popUpButton(name, options).querySelector(".popup-button__value > :first-child");
  return shown && !shown.hasAttribute("data-placeholder") ? (shown.textContent ?? "") : "";
}

/** The choices of the pop-up button's menu, in order; opens the menu and closes it again. Needs a `MenuHost`. */
export async function popUpOptions(name: string | RegExp, options: PopUpOptions = {}): Promise<string[]> {
  const user = options.user ?? userEvent;
  await user.click(popUpButton(name, options));
  const rows = (await screen.findAllByRole("menuitemradio")).map((row) => row.textContent ?? "");
  await user.keyboard("{Escape}");
  return rows;
}

/** Opens the pop-up button's menu and picks the choice named `choice`, as the owner does. Needs a `MenuHost`. */
export async function choosePopUp(name: string | RegExp, choice: string | RegExp, options: PopUpOptions = {}) {
  const user = options.user ?? userEvent;
  await user.click(popUpButton(name, options));
  await user.click(await screen.findByRole("menuitemradio", { name: choice }));
}
