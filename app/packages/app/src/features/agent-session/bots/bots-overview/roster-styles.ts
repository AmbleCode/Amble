import { StyleSheet } from "react-native-unistyles";

/** Pets roster styling: the card grid and the empty state. Tokens only. */
export const rosterStyles = StyleSheet.create((theme) => ({
  tray: { gap: theme.spacing[4] },
  hiddenRow: {
    alignSelf: "flex-start",
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  // Half-width frames with their own side padding, so two columns line up with the column's edges.
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: theme.spacing[3],
    marginHorizontal: -theme.spacing[1.5],
  },
  cardFrame: { width: "50%", minWidth: 0, paddingHorizontal: theme.spacing[1.5] },
  cardFrameCompact: { width: "100%" },
  card: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minHeight: 64,
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    paddingLeft: theme.spacing[3],
    // Room for the menu button in the top corner, so a long name never runs under it.
    paddingRight: 48,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  cardSelected: { borderColor: theme.colors.foreground },
  cardFocused: { borderColor: theme.colors.accent },
  cardBody: { flex: 1, gap: theme.spacing[0.5], minWidth: 0 },
  cardName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  cardMenu: {
    position: "absolute",
    top: theme.spacing[1],
    right: theme.spacing[1] + theme.spacing[1.5],
  },
  empty: {
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[12],
    paddingHorizontal: theme.spacing[4],
  },
  emptyPet: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: theme.colors.border,
    marginBottom: theme.spacing[2],
  },
  centered: { textAlign: "center" },
}));
