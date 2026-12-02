import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

export interface SettingsDetailChromeModel {
  /** One concise line naming the scope of this page. */
  subtitle: string;
}

/** Scope context sits below the fixed header, whose ScreenTitle names the page. */
export function SettingsDetailChrome({ subtitle }: SettingsDetailChromeModel) {
  return (
    <View style={styles.chrome} testID="settings-detail-chrome">
      <Text style={styles.subtitle} testID="settings-detail-scope-subtitle" numberOfLines={1}>
        {subtitle}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  chrome: {
    marginBottom: theme.spacing[3],
    gap: theme.spacing[1],
  },
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
