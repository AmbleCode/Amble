/** Host-owned persistence and presentation ports for the optional downloaded editor. */
import { Platform } from "react-native";
import { createContext, createElement, useContext, type ReactNode } from "react";
import { withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type {
  TerminalAppearanceHost,
  TerminalAppearanceUpdate,
} from "@amble/plugin/client/terminal-appearance";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useAppSettings, MIN_CODE_FONT_SIZE, MAX_CODE_FONT_SIZE } from "@/hooks/use-settings";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import { buildFontFamilyOptions, buildFontSizeOptions } from "@/typography";
import { toXtermTheme } from "@/utils/to-xterm-theme";
import { resolveNativeTerminalFontFamily } from "@/terminal/native-renderer/font.native";
import {
  createTerminalAppearanceSettingsSchema,
  isTerminalFontFamily,
  normalizeTerminalColor,
  TERMINAL_COLOR_KEYS,
  resolveTerminalAppearance,
  type TerminalAppearanceSettings,
} from "../index";
export {
  ANSI_COLOR_KEYS,
  TERMINAL_COLOR_KEYS,
  MAX_GHOSTTY_CONFIG_BYTES,
  isTerminalFontFamily,
  normalizeTerminalColor,
  parseTerminalFontSize,
  mergeTerminalAppearance,
} from "../index";
export type { TerminalAppearanceSettings, TerminalColorKey, TerminalFontBounds } from "../index";
export type {
  SettingsInputHandle,
  ResolvedTerminalAppearance,
} from "@amble/plugin/client/terminal-appearance";
export { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
export { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
export { SettingsSearchSelect } from "@/components/settings/search-select";
export { TextFileSelection } from "@/components/settings/text-file-selection";
export { Button } from "@/components/ui/button";
export { FormTextInput } from "@/components/ui/form-field";

const bounds = { minFontSize: MIN_CODE_FONT_SIZE, maxFontSize: MAX_CODE_FONT_SIZE };
const schema = createTerminalAppearanceSettingsSchema(bounds);
const ThemeContext = createContext<Theme | null>(null);
function AppearanceThemeProvider({ theme, children }: { theme: Theme; children: ReactNode }) {
  return createElement(ThemeContext.Provider, { value: theme }, children);
}
export const TerminalAppearanceProvider = withUnistyles(
  AppearanceThemeProvider,
  (theme: Theme) => ({ theme }),
);

function validColors(colors: unknown): boolean {
  if (!colors || typeof colors !== "object" || Array.isArray(colors)) return false;
  return Object.entries(colors).every(
    ([key, color]) =>
      TERMINAL_COLOR_KEYS.includes(key as (typeof TERMINAL_COLOR_KEYS)[number]) &&
      (color === undefined || (typeof color === "string" && !!normalizeTerminalColor(color))),
  );
}

/** Reject malformed extension writes rather than silently persisting a partial value. */
export function validateTerminalAppearanceUpdate(input: unknown): TerminalAppearanceSettings {
  const invalid = () => {
    throw new Error("TERMINAL_APPEARANCE_INVALID");
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) return invalid();
  const value = input as TerminalAppearanceSettings;
  if (Object.keys(value).some((key) => !["fontFamily", "fontSize", "colors"].includes(key)))
    return invalid();
  if (
    value.fontFamily !== undefined &&
    (typeof value.fontFamily !== "string" || !isTerminalFontFamily(value.fontFamily))
  )
    return invalid();
  if (
    value.fontSize !== undefined &&
    (typeof value.fontSize !== "number" ||
      !Number.isFinite(value.fontSize) ||
      value.fontSize < bounds.minFontSize ||
      value.fontSize > bounds.maxFontSize)
  )
    return invalid();
  if (value.colors !== undefined && !validColors(value.colors)) return invalid();
  return schema.parse(value);
}

export function terminalAppearancePatch(
  saved: { terminalAppearance?: TerminalAppearanceSettings },
  update: TerminalAppearanceUpdate,
) {
  const current = saved.terminalAppearance;
  const next =
    typeof update === "function"
      ? update({
          terminalAppearance: current
            ? { ...current, ...(current.colors ? { colors: { ...current.colors } } : {}) }
            : undefined,
        })
      : update;
  if (!next || Object.keys(next).some((key) => key !== "terminalAppearance"))
    throw new Error("TERMINAL_APPEARANCE_INVALID");
  return { terminalAppearance: validateTerminalAppearanceUpdate(next.terminalAppearance) };
}

export function useTerminalAppearanceHost(): TerminalAppearanceHost {
  const { settings, updateSettings } = useAppSettings();
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error("TERMINAL_APPEARANCE_UNAVAILABLE");
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  return {
    settings: { terminalAppearance: settings.terminalAppearance },
    updateSettings: (update) => updateSettings((saved) => terminalAppearancePatch(saved, update)),
    bounds,
    compact,
    t: (key, values) => String(t(key, values)),
    resolve: (appearance) => {
      const result = resolveTerminalAppearance({
        theme: toXtermTheme(theme.colors.terminal),
        appearance,
        monoFontFamily: settings.monoFontFamily,
        codeFontSize: settings.codeFontSize,
      });
      return Platform.OS === "web"
        ? result
        : { ...result, fontFamily: resolveNativeTerminalFontFamily(result.fontFamily) };
    },
    fontOptions: buildFontFamilyOptions("code", t("settings.appearance.terminal.followCodeFont")),
    sizeOptions: [
      { id: "system", label: t("settings.appearance.terminal.followCodeSize"), value: "" },
      ...buildFontSizeOptions(bounds.minFontSize, bounds.maxFontSize).map(
        ({ id, label, value }) => ({
          id,
          label,
          value: String(value),
        }),
      ),
    ],
    settingsStyles,
    styles: {
      content: { gap: theme.spacing[3] },
      actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
      input: {
        color: theme.colors.foreground,
        fontFamily: theme.fontFamily.mono,
        fontSize: theme.fontSize.code,
        minWidth: 0,
        width: "100%",
      },
      config: { minHeight: theme.spacing[12], textAlignVertical: "top" },
      preview: {
        padding: theme.spacing[4],
        borderRadius: theme.borderRadius.lg,
        overflow: "hidden",
      },
    },
  };
}
