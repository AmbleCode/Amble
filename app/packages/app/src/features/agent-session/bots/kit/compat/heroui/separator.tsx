import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../../tokens";
import { classStyleOf } from "../class-style";

/** A hairline between two things. */
export function Separator({
  className,
  orientation = "horizontal",
}: {
  className?: string;
  orientation?: "horizontal" | "vertical";
}) {
  return (
    <View
      accessibilityRole="none"
      style={[
        orientation === "vertical" ? styles.vertical : styles.horizontal,
        classStyleOf(className),
      ]}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  horizontal: { height: 1, alignSelf: "stretch", backgroundColor: botsColor(theme, "border") },
  vertical: { width: 1, alignSelf: "stretch", backgroundColor: botsColor(theme, "border") },
}));
