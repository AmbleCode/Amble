import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

/**
 * Branded wait state for a preview that has not started yet.
 *
 * It is decoration, not state: it must never claim readiness, hide a failure, or delay the
 * real surface. The host renders the true status as soon as the preview resolves.
 */
export function PreviewSplash({ message }: { message?: string }) {
  return (
    <View
      style={styles.root}
      accessibilityRole="progressbar"
      accessibilityLabel="Starting app preview"
      testID="preview-splash"
    >
      <Text style={styles.mark} accessibilityElementsHidden importantForAccessibility="no">
        Amble
      </Text>
      <Text style={styles.message}>{message ?? "Starting your app"}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    backgroundColor: theme.colors.background,
  },
  mark: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
