import { StyleSheet } from "react-native-unistyles";
/** Same measurements as Hosted usage so the two Billing cards read as one set. */
export const styles = StyleSheet.create((theme) => ({
  meter: {
    padding: theme.spacing[4],
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  caption: { padding: theme.spacing[4], gap: theme.spacing[1] },
  usageBar: {
    width: "100%",
    height: theme.spacing[3],
    borderRadius: theme.borderRadius.full,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  value: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
    flexShrink: 1,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
  },
}));
