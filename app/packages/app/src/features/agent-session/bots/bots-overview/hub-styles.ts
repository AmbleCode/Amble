import { StyleSheet } from "react-native-unistyles";

/** Hub-only styling. Shared bot row text styles stay in the Bots stylesheet. */
export const hubStyles = StyleSheet.create((theme) => ({
  /** A control a thumb presses: at least 44 high on a phone. */
  touch: { minHeight: 44 },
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
  /** The home reads as one centred column: 720 of content inside its own padding. */
  column: {
    width: "100%",
    maxWidth: 720 + theme.spacing[6] * 2,
    alignSelf: "center",
    gap: theme.spacing[6],
  },
  columnCompact: { padding: theme.spacing[4] },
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
