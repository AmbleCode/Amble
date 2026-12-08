// Contains work by Silent Hacks, Apache-2.0.
// Modified by Amble: sparse named colors, strict validation,
// existing renderer font fallback and bounds. See the fork integration provenance.
import { z } from "zod";
import type { ITheme } from "@xterm/xterm";
import { resolveTerminalFontFamily } from "@/terminal/runtime/terminal-font";

export const ANSI_COLOR_KEYS = [
  "black",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightBlack",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite",
] as const;
export const TERMINAL_COLOR_KEYS = [
  "background",
  "foreground",
  "cursor",
  "cursorAccent",
  "selectionBackground",
  "selectionForeground",
  ...ANSI_COLOR_KEYS,
] as const;
export type TerminalColorKey = (typeof TERMINAL_COLOR_KEYS)[number];
export interface TerminalAppearanceSettings {
  fontFamily?: string;
  fontSize?: number;
  colors?: Partial<Record<TerminalColorKey, string>>;
}
export interface TerminalFontBounds {
  minFontSize: number;
  maxFontSize: number;
}
export const MAX_GHOSTTY_CONFIG_BYTES = 64 * 1024;

export function normalizeTerminalColor(value: string): string | undefined {
  const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
  if (!match) return undefined;
  const hex = match[1].toLowerCase();
  return `#${hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex}`;
}

const CSS_WIDE_FONT_KEYWORDS = new Set([
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
  "default",
]);
const GENERIC_FONT_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
]);

function hasDisallowedFontCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f || ";{}<>/\\:()".includes(character);
  });
}

export function isTerminalFontFamily(value: string): boolean {
  // Family names only. No paths, URLs, CSS declarations or control characters.
  if (!value.trim() || value.length > 256 || hasDisallowedFontCharacter(value)) return false;
  const tokens: string[] = [];
  let quote = "",
    start = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ",") {
      tokens.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  if (quote) return false;
  tokens.push(value.slice(start).trim());
  return tokens.every((token) => {
    if (/^(?:"[^"]+"|'[^']+')$/u.test(token)) return true;
    const words = token.split(/ +/);
    // A bare family is a sequence of CSS identifiers. Numbers, punctuation and
    // CSS-wide values need quotes; otherwise they invalidate the entire fallback list.
    return words.every(
      (word) =>
        /^(?:-?[_\p{L}]|--)[_\p{L}\p{N}-]*$/u.test(word) &&
        !CSS_WIDE_FONT_KEYWORDS.has(word.toLowerCase()) &&
        (words.length === 1 || !GENERIC_FONT_FAMILIES.has(word.toLowerCase())),
    );
  });
}

export function parseTerminalFontSize(
  text: string,
  bounds: TerminalFontBounds,
): number | undefined {
  if (!/^\d+(?:\.\d+)?$/.test(text.trim())) return undefined;
  const size = Number(text);
  return Number.isFinite(size) && size >= bounds.minFontSize && size <= bounds.maxFontSize
    ? size
    : undefined;
}

export function createTerminalAppearanceSettingsSchema(bounds: TerminalFontBounds) {
  const color = z.string().transform(normalizeTerminalColor).optional().catch(undefined);
  const colors = z.object(
    Object.fromEntries(TERMINAL_COLOR_KEYS.map((key) => [key, color])) as Record<
      TerminalColorKey,
      typeof color
    >,
  );
  return z.object({
    fontFamily: z.string().refine(isTerminalFontFamily).optional().catch(undefined),
    fontSize: z
      .number()
      .finite()
      .min(bounds.minFontSize)
      .max(bounds.maxFontSize)
      .optional()
      .catch(undefined),
    colors: colors.optional().catch(undefined),
  });
}

export function mergeTerminalAppearance(
  current: TerminalAppearanceSettings,
  patch: TerminalAppearanceSettings,
): TerminalAppearanceSettings {
  return {
    ...current,
    ...patch,
    ...(patch.colors ? { colors: { ...current.colors, ...patch.colors } } : {}),
  };
}

export function resolveTerminalAppearance(input: {
  theme: ITheme;
  appearance?: TerminalAppearanceSettings;
  monoFontFamily: string;
  codeFontSize: number;
}) {
  const appearance = input.appearance ?? {};
  const colors = { ...input.theme };
  for (const key of TERMINAL_COLOR_KEYS) {
    const value = appearance.colors?.[key];
    if (value && normalizeTerminalColor(value)) colors[key] = value;
  }
  const fallback = resolveTerminalFontFamily(input.monoFontFamily);
  const family =
    appearance.fontFamily && isTerminalFontFamily(appearance.fontFamily)
      ? `${appearance.fontFamily}, ${fallback}`
      : fallback;
  return {
    xtermTheme: colors,
    fontFamily: family,
    fontSize: appearance.fontSize ?? input.codeFontSize,
  };
}
