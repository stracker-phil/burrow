import { closeMenu } from "../menu/menuState";
import { overlayTakesKeys } from "../overlay/overlays";
import { clearRegistry, getPageCommand, type PageCommand } from "./registry";
import { isScopeActive } from "./scopes";

/** What the app does with a command that threw or whose promise was rejected: show it and log it. */
export type PageCommandErrorHandler = (error: unknown, command: PageCommand) => void;

export interface RunPageCommandOptions {
  /** The request comes from an overlay itself (a palette row, a shortcuts sheet), so an open overlay does
   *  not hold the command back. */
  fromOverlay?: boolean;
  /** The request comes from outside the window (a CLI request, a link, a notification): deliberate, so an open
   *  overlay does not hold it back either. The app's `page_command` listener (a click in the native menu bar)
   *  does not pass it: the menu greys out what an open sheet holds back, so the flag would only let a stale
   *  click through. */
  fromMenuBar?: boolean;
}

let onError: PageCommandErrorHandler | null = null;

/** Sets where failed commands are reported, once per window; null takes it away. Without one a failure
 *  becomes an unhandled rejection of the window, which `useWindowErrors` reports. */
export function setPageCommandErrorHandler(handler: PageCommandErrorHandler | null) {
  onError = handler;
}

function report(error: unknown, command: PageCommand) {
  if (onError) onError(error, command);
  else void Promise.reject(error instanceof Error ? error : new Error(String(error)));
}

/** Whether the command's scope applies and its `when` allows it, whatever is open above the page. */
export const isEnabled = (command: PageCommand): boolean => isScopeActive(command.scope) && command.when?.() !== false;

/** Runs the command; an open `@burrow/ui` menu closes first, as a native menu does when one of its keys runs. */
export function execute(command: PageCommand) {
  closeMenu();
  try {
    Promise.resolve(command.run()).catch((error: unknown) => report(error, command));
  } catch (error) {
    report(error, command);
  }
}

/** Whether a command would run now, by the rules its key follows: registered, its scope active, enabled, and
 *  no sheet, popover or menu open unless it is `aboveOverlays` or the request is `fromOverlay` or `fromMenuBar`. For a menu's enabled state and a palette's rows. */
export function canRunPageCommand(id: string, options: RunPageCommandOptions = {}): boolean {
  const command = getPageCommand(id);
  if (!command || !isEnabled(command)) return false;
  return options.fromOverlay === true || options.fromMenuBar === true || command.aboveOverlays === true || !overlayTakesKeys();
}

/** Runs a command by id when it can run now (`canRunPageCommand`) and says whether it did; this is what the
 *  app's `page_command` listener (without options), its palette (`fromOverlay`) and its CLI, link and
 *  notification handlers (`fromMenuBar`) call. A failure goes to the error handler. */
export function runPageCommand(id: string, options: RunPageCommandOptions = {}): boolean {
  const command = getPageCommand(id);
  if (!command || !canRunPageCommand(id, options)) return false;
  execute(command);
  return true;
}

/** Forgets every command, scope and override and the error handler; for an app's test setup. */
export function resetPageCommands() {
  clearRegistry();
  onError = null;
}
