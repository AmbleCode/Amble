import { StyleSheet } from "react-native-unistyles";

/** Home roster styling: the tray and the empty state. Tokens only. */
export const rosterStyles = StyleSheet.create((theme) => ({
  tray: { gap: theme.spacing[4] },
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
