export {
  ANSI_COLOR_KEYS,
  TERMINAL_COLOR_KEYS,
  MAX_GHOSTTY_CONFIG_BYTES,
  createTerminalAppearanceSettingsSchema,
  isTerminalFontFamily,
  normalizeTerminalColor,
  parseTerminalFontSize,
  mergeTerminalAppearance,
  resolveTerminalAppearance,
} from "./appearance";
export type {
  TerminalAppearanceSettings,
  TerminalColorKey,
  TerminalFontBounds,
} from "./appearance";
