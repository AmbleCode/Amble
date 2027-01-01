import { StyleSheet } from "react-native-unistyles";

/** Home roster styling: the tray. Tokens only. */
export const rosterStyles = StyleSheet.create((theme) => ({
  tray: { gap: theme.spacing[4] },
  // A project's heading is already a touch line high, so a phone needs less of the column's gap.
  underHeader: { marginTop: -theme.spacing[3] },
}));
