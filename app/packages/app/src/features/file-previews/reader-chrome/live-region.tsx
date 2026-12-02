import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";

/** Announces a short message to assistive technology without taking layout space. */
export function ReaderLiveRegion({ message }: { message: string }) {
  return (
    <Text accessibilityLiveRegion="polite" style={styles.hidden}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create(() => ({
  hidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 },
}));
