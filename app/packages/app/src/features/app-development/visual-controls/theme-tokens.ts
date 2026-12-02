import type { Theme } from "@/styles/theme";
import type { VisualTokenSource } from "./types";

/**
 * Adapter over the app's existing theme owner (`packages/app/src/styles/theme.ts`).
 * The visual-controls feature never defines its own palette or scale; a host
 * surface passes the live theme in so changes preview against the real tokens.
 */
export function visualTokensFromTheme(theme: Theme): VisualTokenSource {
  return {
    spacing: theme.spacing,
    fontSize: theme.fontSize,
    fontWeight: theme.fontWeight,
    colors: {
      foreground: theme.colors.foreground,
      foregroundMuted: theme.colors.foregroundMuted,
      accent: theme.colors.accent,
      destructive: theme.colors.destructive,
      surface0: theme.colors.surface0,
      surface1: theme.colors.surface1,
      surface2: theme.colors.surface2,
      surface3: theme.colors.surface3,
    },
  };
}

/**
 * Standalone fallback for a surface that has no theme in scope yet (tests,
 * review fixtures). Values mirror the default Amble dark theme; real surfaces
 * should pass `visualTokensFromTheme(theme)` instead.
 */
export const DEFAULT_VISUAL_TOKENS: VisualTokenSource = {
  spacing: { 0: 0, 1: 4, 2: 8, 4: 16, 6: 24, 8: 32 },
  fontSize: { sm: 12, base: 14, lg: 16, xl: 18, "2xl": 20 },
  fontWeight: { normal: "normal", medium: "500", semibold: "600", bold: "bold" },
  colors: {
    foreground: "#f2f2f0",
    foregroundMuted: "#b0b0ac",
    accent: "#326b9e",
    destructive: "#c64f43",
    surface0: "#141618",
    surface1: "#1b1e21",
    surface2: "#24282c",
    surface3: "#33383d",
  },
};
