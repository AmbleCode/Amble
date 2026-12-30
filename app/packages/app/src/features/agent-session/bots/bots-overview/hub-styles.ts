import { StyleSheet } from "react-native-unistyles";

/** Hub-only styling. Shared bot row text styles stay in the Bots stylesheet. */
export const hubStyles = StyleSheet.create((theme) => ({
  /** A control a thumb presses: at least 44 high on a phone. */
  touch: { minHeight: 44 },
  headerText: { flexShrink: 1, minWidth: 0, gap: theme.spacing[1] },
  subtitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  clear: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  clearText: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  /** The home reads as one column, as wide as a comfortable line of text. */
  column: { width: "100%", maxWidth: 760, alignSelf: "center", gap: theme.spacing[6] },
  section: { gap: theme.spacing[2] },
  needsCard: {
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  needsDivider: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  needsEntry: { gap: theme.spacing[1], paddingVertical: theme.spacing[3] },
  needsHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
  },
  // The text keeps a readable width; in a narrow panel the actions move to their own line.
  needsText: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0, gap: theme.spacing[0.5] },
  needsActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    marginLeft: "auto",
  },
  needsHeadCompact: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
  },
  needsTextCompact: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  needsActionsBelow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    marginTop: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
  },
  // At large system text a long label wraps inside its button instead of leaving the card.
  needsAction: { maxWidth: "100%" },
  needsActionText: { flexShrink: 1, textAlign: "center" },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  sectionCount: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  factsAtRest: { opacity: 0 },
  facts: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  factsWarning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  reasonLine: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1.5] },
  reasonApproval: { flexShrink: 1, color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  reasonFailed: { flexShrink: 1, color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  reasonNote: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
