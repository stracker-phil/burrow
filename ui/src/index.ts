/** The public API of `@burrow/ui`: everything an app may import. Anything not exported here is internal
 *  and may change in any release (ADR 0006). */
export { useBindingLabel, usePageCommands } from "./commands/hooks";
export { handlePageKeydown, installPageKeys, pageCommandForKey, type PageKeydown } from "./commands/keys";
export {
  bindingHolders,
  bindingOf,
  getPageCommand,
  listPageCommands,
  registerPageCommands,
  setBindingOverrides,
  type BindingOverrides,
  type PageCommand,
} from "./commands/registry";
export {
  canRunPageCommand,
  resetPageCommands,
  runPageCommand,
  setPageCommandErrorHandler,
  type PageCommandErrorHandler,
  type RunPageCommandOptions,
} from "./commands/run";
export { activePageScopes, getPageScope, registerPageScope, type PageScope } from "./commands/scopes";
export { ErrorBoundary, type ErrorBoundaryProps, type ErrorBoundaryTexts } from "./error/ErrorBoundary";
export { chordLabel, chordOfEvent, formatBinding, matchesBinding, parseBinding, type Chord, type KeyLike } from "./keys/chord";
export {
  activatesControl,
  isRecordingTarget,
  isTextInput,
  keyVerdict,
  typingTakesKey,
  type KeydownLike,
  type KeyVerdict,
  type KeyVerdictOptions,
} from "./keys/dispatch";
export { confirm, resetConfirm, type Question } from "./modal/confirm";
export { ConfirmHost, ConfirmSheet, type ConfirmSheetProps, type ConfirmTexts } from "./modal/ConfirmSheet";
export { Modal, type ModalProps } from "./modal/Modal";
export {
  isTopOverlay,
  openOverlays,
  overlayTakesKeys,
  resetOverlays,
  useOverlay,
  useOverlays,
  type Overlay,
  type OverlayKind,
} from "./overlay/overlays";
export { Palette, type PaletteProps, type PaletteTexts } from "./palette/Palette";
export type { PaletteRow, PaletteSection } from "./palette/rows";
export { Popover, type PopoverProps } from "./popover/Popover";
export { Toasts, type ToastTexts } from "./toasts/Toasts";
export {
  dismissToast,
  resetToasts,
  shownToasts,
  toast,
  useToasts,
  type Toast,
  type ToastAction,
  type ToastKind,
} from "./toasts/toastStore";
export { TooltipHost } from "./tooltip/TooltipHost";
export {
  motionMs,
  useFlash,
  useGlide,
  useHeightGlide,
  useListGlide,
  usePresence,
  type ListGlideOptions,
  type MotionToken,
  type Presence,
} from "./motion/motion";
export { fold, matching, ranked, rankMatch } from "./rank/rank";
export { MenuHost, type MenuHostProps, type MenuTexts } from "./menu/MenuHost";
export {
  closeMenu,
  isMenuOpen,
  openContextMenu,
  openMenu,
  useMenuOpenOn,
  type MenuAt,
  type MenuEntry,
  type MenuItem,
  type MenuOptions,
} from "./menu/menuState";
export { place, type Box, type Placement } from "./menu/placement";
export { PopUpButton, type PopUpButtonProps, type PopUpOption } from "./menu/PopUpButton";
export { SegmentedControl, type SegmentedControlProps } from "./segmented/SegmentedControl";
export {
  DrillRow,
  Group,
  Row,
  SegmentedRow,
  Switch,
  SwitchInput,
  type DrillRowProps,
  type GroupProps,
  type RowProps,
  type SegmentedRowProps,
  type SwitchInputProps,
  type SwitchProps,
} from "./settings/blocks";
export { DraftField, NumberField, TextField, type DraftFieldProps, type FieldTexts, type NumberFieldProps, type TextFieldProps } from "./settings/fields";
export { resolveSettingsTarget, searchSettings, type SettingsMatch, type SettingsPage, type SettingsRow, type SettingsTarget } from "./settings/pages";
export { settingsIndexProblems } from "./settings/searchIndex";
export type { SettingsTexts } from "./settings/SettingsNav";
export { SettingsWindow, type SettingsReveal, type SettingsWindowProps } from "./settings/SettingsWindow";
export { ShortcutRecorder, type ShortcutRecorderProps, type ShortcutTexts } from "./settings/ShortcutRecorder";
export { reassignQuestion, ShortcutRow, type Reassignment, type ShortcutRowProps } from "./settings/ShortcutRow";
export { StatusValue, type StatusTexts, type StatusTone, type StatusValueProps } from "./settings/StatusValue";
export type { FieldCommit, FieldVerdict } from "./settings/useDraft";
export { PALETTE_TOKENS, type PaletteToken } from "./styles/contract";
export { contrastRatio, hexToRgb, over, type Rgb } from "./styles/contrast";
export {
  applyAppearance,
  applyLook,
  applyTextSize,
  followAppearance,
  resolveScheme,
  systemIsDark,
  SYSTEM_ACCENT,
  type Appearance,
  type SchemeChoice,
  type SchemePerMode,
  type TextSize,
} from "./theme/theme";
export { useAppearance } from "./theme/useAppearance";
export { isDocumentVisible } from "./window/documentVisible";
export { installNativeMenuGuard } from "./window/nativeMenu";
export { useDocumentVisible } from "./window/useDocumentVisible";
export { useWindowErrors } from "./window/useWindowErrors";
export { trackWindowFocus } from "./window/windowFocus";
