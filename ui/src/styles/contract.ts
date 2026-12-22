/** The color and shadow tokens `@burrow/ui`'s stylesheets read and never define: an app's palette
 *  must define every one of them for both schemes (ADR 0010). An app's palette
 *  test checks its files against this list. */
export const PALETTE_TOKENS = [
  "--window-bg",
  "--panel-bg",
  "--sidebar-bg",
  "--fill-subtle",
  "--fill-hover",
  "--fill-pressed",
  "--scrim",
  "--tooltip-bg",
  "--tooltip-text",
  "--tooltip-border",
  "--text",
  "--text-strong",
  "--text-secondary",
  "--text-muted",
  "--text-on-accent",
  "--danger-text",
  "--positive-text",
  "--warning-text",
  "--control",
  "--control-pressed",
  "--control-shadow",
  "--field",
  "--field-line",
  "--knob",
  "--border",
  "--hairline",
  "--accent",
  "--accent-text",
  "--focus-ring-color",
  "--shadow-popover",
  "--shadow-raised",
] as const;

export type PaletteToken = (typeof PALETTE_TOKENS)[number];
