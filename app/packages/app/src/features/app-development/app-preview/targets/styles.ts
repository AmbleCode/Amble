import { StyleSheet } from "react-native-unistyles";
export const styles = StyleSheet.create((theme) => ({
  hidden: { display: "none" },
  content: { gap: theme.spacing[3], minWidth: 0 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  target: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  description: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  field: { flex: 1, minWidth: 100 },
  panel: { padding: theme.spacing[4] },
  hint: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
  headerStatus: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    maxWidth: 180,
    flexShrink: 1,
  },
}));
