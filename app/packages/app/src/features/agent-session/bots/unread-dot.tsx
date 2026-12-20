// Amble's unread dot: a quiet gold mark on a Bot's or room's face. No Conduit code is used.
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

export function UnreadDot({ testID }: { testID?: string }) {
  return <View pointerEvents="none" style={styles.dot} testID={testID} />;
}

const styles = StyleSheet.create((theme) => ({
  dot: {
    position: "absolute",
    top: -2,
    right: -2,
    width: 11,
    height: 11,
    borderRadius: theme.borderRadius.full,
    backgroundColor: "#e5b53b",
    borderWidth: 2,
    borderColor: theme.colors.surface0,
  },
}));
