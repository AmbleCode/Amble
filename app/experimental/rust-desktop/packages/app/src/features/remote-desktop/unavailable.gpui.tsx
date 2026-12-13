import { Text } from "react-native";

// Do not mount the mobile viewer while this target has no trusted media surface.
// Auto-open intents must never reach a stream or virtual-display owner here.
export function UnavailableViewer() {
  return (
    <Text accessibilityRole="alert">
      Open the standard Amble desktop app to view a computer or a shared app.
    </Text>
  );
}
