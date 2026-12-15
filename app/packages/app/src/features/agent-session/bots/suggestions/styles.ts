import { StyleSheet } from "react-native-unistyles";

export const styles = StyleSheet.create((theme) => ({
  rail: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    marginHorizontal: "auto",
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[2],
    flexShrink: 1,
  },
  card: {
    // Roomy, rounded and quiet, like OpenBot's Bot cards: the title leads, the description is
    // muted, and one clear action sits at the end.
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface1,
    // Never taller than about 40% of the chat; the body scrolls inside the card.
    maxHeight: "40%",
    minHeight: 0,
  },
  cardCompact: { maxHeight: "45%" },
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  headerText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  body: { gap: theme.spacing[2] },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  title: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  collapsedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    minHeight: 44,
  },
  collapsedTitle: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  editor: { minHeight: 96, textAlignVertical: "top" },
  diff: {
    gap: 0,
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  pendingRow: {
    gap: theme.spacing[1],
    padding: theme.spacing[4],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface1,
  },
}));
