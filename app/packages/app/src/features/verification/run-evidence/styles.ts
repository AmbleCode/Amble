import { StyleSheet } from "react-native-unistyles";
import { Platform } from "react-native";
export const evidenceStyles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3], minWidth: 0 },
  row: { gap: theme.spacing[1], minWidth: 0, paddingVertical: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  identifier: {
    minWidth: 0,
    ...(Platform.OS === "web" ? { overflowWrap: "anywhere" as const } : {}),
  },
}));
