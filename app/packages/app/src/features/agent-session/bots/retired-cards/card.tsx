import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";

export function RetiredCardText({ text }: { text: string }) {
  return (
    <Text selectable style={styles.text} testID="retired-card-text">
      {text}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    marginVertical: theme.spacing[2],
  },
}));
