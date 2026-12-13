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
  /** A wide window centres 720 of content inside the column's own padding. */
  wideColumn: { maxWidth: 720 + theme.spacing[6] * 2 },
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
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
  },
  needsText: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  restDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: theme.colors.foregroundMuted,
  },
  reasonRest: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  sectionCount: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  card: { borderWidth: 1, borderLeftWidth: 3, backgroundColor: theme.colors.surface1 },
  cardApproval: {
    borderColor: theme.colors.statusWarning,
    backgroundColor: theme.colors.statusWarningTint,
  },
  cardFailed: {
    borderColor: theme.colors.statusDanger,
    backgroundColor: theme.colors.statusDangerTint,
  },
  facts: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  factsWarning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  reasonLine: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1.5] },
  reasonApproval: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  reasonFailed: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
  reasonWorking: { color: theme.colors.statusSuccess, fontSize: theme.fontSize.sm },
  pulse: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.statusSuccess,
  },
}));
