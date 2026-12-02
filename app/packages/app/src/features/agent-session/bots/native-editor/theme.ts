import type { Theme } from "@/styles/theme";
import type { EditorTheme } from "./bridge";

/** Theme props for the third-party editor hosts, refreshed by withUnistyles. */
export function editorThemeProps(theme: Theme): { palette: EditorTheme } {
  return {
    palette: {
      foreground: theme.colors.foreground,
      muted: theme.colors.foregroundMuted,
      background: theme.colors.background,
      border: theme.colors.border,
      highlight: theme.colors.interactionHighlight,
      fontFamily: theme.fontFamily.ui,
      monoFamily: theme.fontFamily.mono,
      fontSize: theme.fontSize.content,
      smallSize: theme.fontSize.sm,
    },
  };
}
