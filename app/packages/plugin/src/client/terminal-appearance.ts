/** Optional Terminal Appearance extension bridge. Supplied by the viewing Amble app.
 * Values are device-local; this API cannot start a terminal or access a host file. */
import type { ComponentType, ReactNode, Ref } from "react";
import type { TextInputProps, TextStyle, ViewStyle } from "react-native";
import type { SettingsInputHandle, SettingsRowProps, SettingsSectionProps } from "./ui.js";
export type { SettingsInputHandle } from "./ui.js";

export type TerminalColorKey =
  | "background"
  | "foreground"
  | "cursor"
  | "cursorAccent"
  | "selectionBackground"
  | "selectionForeground"
  | "black"
  | "red"
  | "green"
  | "yellow"
  | "blue"
  | "magenta"
  | "cyan"
  | "white"
  | "brightBlack"
  | "brightRed"
  | "brightGreen"
  | "brightYellow"
  | "brightBlue"
  | "brightMagenta"
  | "brightCyan"
  | "brightWhite";
export interface TerminalAppearanceSettings {
  fontFamily?: string;
  fontSize?: number;
  colors?: Partial<Record<TerminalColorKey, string>>;
}
export interface TerminalFontBounds {
  minFontSize: number;
  maxFontSize: number;
}
export interface ResolvedTerminalAppearance {
  fontFamily: string;
  fontSize: number;
  xtermTheme: Partial<Record<TerminalColorKey, string>>;
}
export interface TerminalAppearanceDeviceSettings {
  terminalAppearance?: TerminalAppearanceSettings;
}
export type TerminalAppearanceUpdate =
  | TerminalAppearanceDeviceSettings
  | ((saved: TerminalAppearanceDeviceSettings) => TerminalAppearanceDeviceSettings);
export interface TerminalAppearanceHost {
  settings: TerminalAppearanceDeviceSettings;
  updateSettings(update: TerminalAppearanceUpdate): Promise<void>;
  bounds: TerminalFontBounds;
  resolve(appearance: TerminalAppearanceSettings): ResolvedTerminalAppearance;
  t(key: string, values?: Record<string, string | number>): string;
  fontOptions: { id: string; label: string; value: string }[];
  sizeOptions: { id: string; label: string; value: string }[];
  compact: boolean;
  styles: {
    content: ViewStyle;
    actions: ViewStyle;
    input: TextStyle;
    config: TextStyle;
    preview: ViewStyle;
  };
  settingsStyles: {
    rowHint: TextStyle;
    rowTitle: TextStyle;
    rowValue: TextStyle;
    rowError: TextStyle;
  };
}
export declare function useTerminalAppearanceHost(): TerminalAppearanceHost;
export declare const TerminalAppearanceProvider: ComponentType<{ children: ReactNode }>;
export declare const ANSI_COLOR_KEYS: readonly TerminalColorKey[];
export declare const TERMINAL_COLOR_KEYS: readonly TerminalColorKey[];
export declare const MAX_GHOSTTY_CONFIG_BYTES: number;
export declare function isTerminalFontFamily(value: string): boolean;
export declare function normalizeTerminalColor(value: string): string | undefined;
export declare function parseTerminalFontSize(
  value: string,
  bounds: TerminalFontBounds,
): number | undefined;
export declare function mergeTerminalAppearance(
  current: TerminalAppearanceSettings,
  patch: TerminalAppearanceSettings,
): TerminalAppearanceSettings;

// Reused Amble primitives; no terminal editor, parser or extension entry ships here.
export declare const SettingsCard: ComponentType<{ children: ReactNode; testID?: string }>;
export declare const SettingsRow: ComponentType<SettingsRowProps & { stackOnCompact?: boolean }>;
export declare const SettingsSection: ComponentType<SettingsSectionProps>;
export declare const SettingsDisclosureRow: ComponentType<{
  title: string;
  testID?: string;
  children: ReactNode;
}>;
export declare const Button: ComponentType<{
  children: ReactNode;
  onPress(): void;
  disabled?: boolean;
  variant?: "outline" | "secondary";
  size?: "sm" | "md";
}>;
export declare const FormTextInput: ComponentType<
  Omit<TextInputProps, "value" | "defaultValue" | "ref"> & {
    initialValue?: string;
    ref?: Ref<SettingsInputHandle>;
    size?: "sm" | "md";
  }
>;
export declare const SettingsSearchSelect: ComponentType<{
  label: string;
  value: string;
  options: { id: string; label: string; value: string }[];
  onChange(value: string): void;
  disabled: boolean;
  error?: string;
  testID?: string;
  searchPlaceholder: string;
  customValuePrefix: string;
  fontPreview?: boolean;
}>;
export declare const TextFileSelection: ComponentType<{
  label: string;
  nativeHint: string;
  maxBytes: number;
  disabled: boolean;
  onStart(): void;
  onSelect(text: string): void;
  onError(error: "fileFailed" | "tooLarge"): void;
}>;
