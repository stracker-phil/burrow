/** The public API of `@burrow/ui`: everything an app may import. Anything not exported here is internal
 *  and may change in any release (ADR 0006). */
export { useBinding, useBindingLabel, usePageCommands, withKey } from "./commands/hooks";
export { itemCommands, type ItemCommand, type ItemCommands } from "./commands/itemCommands";
export { handlePageKeydown, installPageKeys, pageCommandForKey, type PageKeydown } from "./commands/keys";
export {
  bindingHolders,
  bindingOf,
  getPageCommand,
  listPageCommands,
  registerPageCommands,
  setBindingOverrides,
  setMenuKeys,
  withBinding,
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
export { ariaKeyShortcuts, chordLabel, chordOfEvent, formatBinding, matchesBinding, parseBinding, type Chord, type KeyLike } from "./keys/chord";
export { acceptsGlobal, findTakenShortcut, SYSTEM_SHORTCUTS, type TakenShortcut } from "./keys/global";
export { menuCanCarry } from "./keys/menuKey";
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
export { useAutoGrow } from "./hooks/useAutoGrow";
export { useNow } from "./hooks/useNow";
export { useElementSize, useWindowSize, type Size } from "./hooks/useSize";
export { unlisten, useListen, type Subscription } from "./hooks/useListen";
export { onShown } from "./window/onShown";
export { undoToast } from "./toasts/undoToast";
export { useDebounced, type DebounceOptions } from "./hooks/useDebounced";
export { useApiResult, type ApiResult, type ApiResultOptions } from "./hooks/useApiResult";
export { createAutosave, flushAutosaves, type Autosave, type AutosaveOptions, type StandingAutosave } from "./hooks/autosave";
export { useAutosave } from "./hooks/useAutosave";
export type { DataAttributes } from "./attributes";
export { classNames } from "./classNames";
export { formatBytes, formatCount, plural } from "./format/format";
export { emptyHistory, stepBack, stepForward, visit, type History, type HistoryRules } from "./list/history";
export { useFieldListKeys, type FieldListKeys, type FieldListKeysOptions } from "./list/useFieldListKeys";
export { useListKeys, type ListKeysOptions } from "./list/useListKeys";
export { revealIn } from "./list/revealIn";
export { HistoryButtons, type HistoryButtonsProps, type HistoryButtonsTexts } from "./list/HistoryButtons";
export { Disclosure, type DisclosureProps } from "./views/Disclosure";
export { EmptyState, type EmptyStateProps } from "./views/EmptyState";
export { Skeleton, type SkeletonProps } from "./views/Skeleton";
export { InlineText, type InlineTextProps } from "./inline/InlineText";
export { InlineAlert, type InlineAlertProps } from "./alert/InlineAlert";
export { useLaunchEvents, type LaunchEventsOptions, type LaunchStage } from "./launch/useLaunchEvents";
export { createRequestHelpers, type RequestHelperOptions, type RequestHelpers } from "./requests/requests";
export { createErrorReader, type AppError, type AppErrorField } from "./requests/appError";
export { createErrorReporting, type ErrorReporting, type ErrorReportingOptions, type ErrorReportingTexts } from "./requests/errorReporting";
export {
  setTimeLocale,
  shortWhen,
  timeAgo,
  timeFromNow,
  type RelativeTimeOptions,
  type RelativeTimeTexts,
  type TimeFromNowTexts,
} from "./time/relative";
export { askedConfirmation, confirm, resetConfirm, type Confirmation, type Question } from "./modal/confirm";
export { ConfirmHost, ConfirmSheet, type ConfirmSheetProps, type ConfirmTexts } from "./modal/ConfirmSheet";
export { Modal, type ModalProps } from "./modal/Modal";
export { FormField, fieldErrors, type FieldControlProps, type FormFieldProps } from "./form/FormField";
export { SheetForm, type SheetFormProps, type SheetFormTexts } from "./form/SheetForm";
export { askedPrompt, prompt, resetPrompt, type OpenPrompt, type PromptQuestion } from "./modal/prompt";
export { PromptHost, PromptSheet, type PromptSheetProps, type PromptTexts } from "./modal/PromptSheet";
export { resetFocusFallback, setFocusFallback } from "./overlay/focusFallback";
export {
  isTopOverlay,
  openOverlays,
  overlayTakesKeys,
  resetOverlays,
  topOverlay,
  useOverlay,
  useOverlays,
  type Overlay,
  type OverlayKind,
} from "./overlay/overlays";
export { Palette, type PaletteProps, type PaletteTexts } from "./palette/Palette";
export { PanelInput, type PanelInputProps } from "./panel/PanelInput";
export { PanelPrompt, type PanelPromptProps } from "./panel/PanelPrompt";
export { PanelCaption, PanelList, PanelOption, type PanelListProps, type PanelOptionProps } from "./panel/PanelList";
export { PanelFooter, PanelHintItem, type PanelFooterProps, type PanelHint } from "./panel/PanelFooter";
export { useTabTrap } from "./panel/useTabTrap";
export type { PaletteRow, PaletteRunEvent, PaletteSection } from "./palette/rows";
export { menuPaletteRows, parsePrefix, settingsPaletteRows, type MenuCommand, type MenuPaletteRow, type MenuPaletteRowsOptions, type PalettePrefix, type SettingsPaletteRow, type SettingsPaletteRowsOptions } from "./palette/glue";
export { Popover, type PopoverProps } from "./popover/Popover";
export { copyWithToast } from "./toasts/copyWithToast";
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
  usePresentValue,
  type ListGlideOptions,
  type MotionToken,
  type Presence,
} from "./motion/motion";
export { fold, matching, rankIndex, ranked, rankMatch, type RankIndex } from "./rank/rank";
export { MenuHost, type MenuHostProps, type MenuTexts } from "./menu/MenuHost";
export {
  closeMenu,
  isMenuOpen,
  openContextMenu,
  openMenu,
  shownMenu,
  useMenuOpenOn,
  type MenuAt,
  type MenuEntry,
  type MenuItem,
  type MenuOptions,
  type OpenMenu,
} from "./menu/menuState";
export { place, type Box, type Placement } from "./menu/placement";
export { PopUpButton, type PopUpButtonProps, type PopUpGroup, type PopUpOption } from "./menu/PopUpButton";
export { ShortcutsDialog, type ShortcutsDialogProps, type ShortcutsTexts } from "./shortcuts/ShortcutsDialog";
export { Sidebar, type SidebarProps, type SidebarTexts } from "./sidebar/Sidebar";
export { SidebarRow, SidebarSection, type SidebarRowProps, type SidebarSectionProps } from "./sidebar/SidebarRow";
export { SearchField, type SearchFieldProps } from "./search/SearchField";
export { Splitter, type SplitterProps } from "./splitter/Splitter";
export { usePaneSize, type PaneSize, type PaneSizeOptions } from "./splitter/usePaneSize";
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
export { useDraft, type DraftOptions, type FieldCommit, type FieldVerdict } from "./settings/useDraft";
export { DateField, TimeField, type DateFieldProps, type TimeFieldProps } from "./settings/fields";
export { focusSettingsSearch } from "./settings/searchFocus";
export { useOpenSettings } from "./settings/reveal";
export { KeyCaps, type KeyCapsProps } from "./keys/KeyCaps";
export { FixedShortcutRow, type FixedShortcutRowProps } from "./settings/ShortcutRow";
export { SettingsFilter, type SettingsFilterProps } from "./settings/SettingsFilter";
export {
  ShortcutsPage,
  type ShortcutGroup,
  type ShortcutEdit,
  type ShortcutHolder,
  type ShortcutItem,
  type ShortcutsPageProps,
  type ShortcutsPageTexts,
} from "./settings/ShortcutsPage";
export { menuShortcutGroups, type MenuShortcut, type MenuShortcutGroupsOptions } from "./settings/menuShortcuts";
export { commandShortcutGroups, type CommandShortcutGroupsOptions } from "./settings/commandShortcuts";
export { settingsIndexRows, type IndexRowTexts } from "./settings/indexRows";
export {
  settingsWindowCommands,
  type SettingsWindowCommandOptions,
  type SettingsWindowCommandTexts,
} from "./settings/windowCommands";
export { statusDiagnostics } from "./settings/statusGroups";
export { useSettingsRoute, type SettingsRoute, type SettingsRouteOptions } from "./settings/useSettingsRoute";
export {
  AppearanceRow,
  SchemePicker,
  type AppearanceOption,
  type AppearanceRowProps,
  type AppearanceTexts,
  type SchemePickerProps,
} from "./settings/AppearanceRow";
export { ACCENT_HUES, accentHueToken, accentHueTokens, type AccentHue } from "./accent/hues";
export { AccentDot, AccentSwatches, type AccentDotProps, type AccentSwatch, type AccentSwatchesProps } from "./accent/AccentSwatches";
export { AccentRow, type AccentRowProps } from "./settings/AccentRow";
export { TEXT_SIZES, TextSizeRow, type TextSizeName, type TextSizeRowProps, type TextSizeStep } from "./settings/TextSizeRow";
export { nextTextSize, textSizeCommands, type TextSizeCommandsOptions, type TextSizeCommandTexts } from "./settings/textSizeCommands";
export {
  AboutPage,
  DataFolderRow,
  LogFolderRow,
  type AboutPageProps,
  type AboutTexts,
  type DataFolderRowProps,
  type LogFolderRowProps,
} from "./settings/AboutPage";
export { LaunchAtLoginRow, type LaunchAtLoginRowProps, type LaunchAtLoginTexts } from "./settings/LaunchAtLoginRow";
export { DiagnosticsGroups, type DiagnosticGroup, type DiagnosticRow, type DiagnosticsGroupsProps } from "./settings/DiagnosticsGroups";
export type { StatusGroup, StatusRow } from "./settings/statusRows";
export { PALETTE_TOKENS, type PaletteToken } from "./styles/contract";
export { contrastRatio, hexToRgb, over, type Rgb } from "./styles/contrast";
export { scrollRuleProblems } from "./styles/scrollRules";
export {
  applyAppearance,
  applyLook,
  applyTextSize,
  applyRememberedAppearance,
  followAppearance,
  rememberAppearance,
  rememberedAppearance,
  resolveScheme,
  systemIsDark,
  SYSTEM_ACCENT,
  type Appearance,
  type RememberedAppearance,
  type SchemeChoice,
  type SchemePerMode,
  type TextSize,
} from "./theme/theme";
export { useAppearance } from "./theme/useAppearance";
export { useLook, useSystemDark, type Look } from "./theme/useLook";
export { isDocumentVisible } from "./window/documentVisible";
export { installNativeMenuGuard } from "./window/nativeMenu";
export { useDocumentVisible } from "./window/useDocumentVisible";
export { useWindowErrors } from "./window/useWindowErrors";
export { trackWindowFocus } from "./window/windowFocus";
export { WindowRoot, type WindowRootProps, type WindowRootTexts } from "./window/WindowRoot";
export {
  recordCommand,
  recordUsage,
  recorded,
  runVia,
  setUsageRecorder,
  useRecordedOverlays,
  useRecordedView,
  type UsageEvent,
  type UsageLaunchHow,
  type UsageOverlayAction,
  type UsageVia,
  type UsageWindowAction,
} from "./usage/usage";
