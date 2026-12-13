import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";
import { botsColor } from "../tokens";

/**
 * One thing on its own: a memory, an item that needs you, an approval. The settings card shape
 * with no shadow; `highlighted` rings the one a link or a notification opened.
 */
export function Card({
  children,
  highlighted,
  style,
  testID,
}: {
  children: ReactNode;
  highlighted?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      style={[settingsStyles.card, styles.card, highlighted ? styles.highlighted : null, style]}
      testID={testID}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: { gap: theme.spacing[2], padding: theme.spacing[4] },
  highlighted: { borderWidth: theme.borderWidth[2], borderColor: botsColor(theme, "ring") },
}));
