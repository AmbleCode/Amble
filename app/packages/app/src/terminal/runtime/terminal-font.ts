// Modified by Amble Contributors. See app/MODIFICATIONS.md.
const DEFAULT_TERMINAL_FONT_SIZE = 13;

/**
 * Mono families the native terminal renderer can actually load, per platform.
 * `terminal/native-renderer/font.native.ts` resolves against this list before it
 * falls back, and appearance's code-font picker offers only these on native, so
 * a selected family cannot silently render as the fallback. Matching is
 * case-insensitive; the stored value keeps the casing here.
 */
export const NATIVE_MONO_FONT_FAMILIES = {
  ios: ["Menlo", "Courier New", "Courier"],
  android: ["monospace", "sans-serif-monospace"],
  default: ["monospace"],
} as const;

export const DEFAULT_TERMINAL_FONT_FAMILY = [
  // Prefer common developer fonts, with Nerd Font variants for prompt/TUI glyphs.
  "JetBrains Mono",
  "JetBrainsMono Nerd Font",
  "JetBrainsMono NF",
  "MesloLGM Nerd Font",
  "MesloLGM NF",
  "Hack Nerd Font",
  "FiraCode Nerd Font",
  // PUA-only fallback (many Nerd glyphs live here on some systems).
  "Symbols Nerd Font",
  // System fallbacks.
  "SF Mono",
  "Menlo",
  "Monaco",
  "Consolas",
  "'Liberation Mono'",
  "monospace",
].join(", ");

export function resolveTerminalFontFamily(fontFamily: string | undefined): string {
  const trimmed = fontFamily?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_TERMINAL_FONT_FAMILY;
}

export function resolveTerminalFontSize(fontSize: number | undefined): number {
  return typeof fontSize === "number" && Number.isFinite(fontSize) && fontSize > 0
    ? fontSize
    : DEFAULT_TERMINAL_FONT_SIZE;
}
