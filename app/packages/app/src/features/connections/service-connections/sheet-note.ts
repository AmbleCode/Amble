import { StyleSheet } from "react-native-unistyles";

/** Plain text inside a Connections sheet: empty, failed and error lines. */
export const settingsSheetNote = StyleSheet.create((theme) => ({
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
    paddingVertical: theme.spacing[2],
  },
}));
