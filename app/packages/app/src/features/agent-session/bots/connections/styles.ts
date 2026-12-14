import { StyleSheet } from "react-native-unistyles";
export const styles = StyleSheet.create((theme) => ({
  root: { width: "100%", maxWidth: 720, alignSelf: "center", gap: theme.spacing[4] },
  section: { gap: theme.spacing[2] },
  hidden: { display: "none" },
  cardRow: { gap: theme.spacing[2], padding: theme.spacing[4] },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  record: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  // Brand card: tile on the left, name and detail in the middle, action or status on the right.
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    padding: theme.spacing[3],
  },
  cardBody: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  cardAside: { alignItems: "flex-end", gap: theme.spacing[1] },
  statusChip: {
    alignSelf: "flex-start",
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
  },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontFamily: theme.fontFamily.ui,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontFamily: theme.fontFamily.ui,
    fontWeight: theme.fontWeight.medium,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.ui,
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.ui,
  },
}));
