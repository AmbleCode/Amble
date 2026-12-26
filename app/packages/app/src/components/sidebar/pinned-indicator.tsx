import { View } from "react-native";
import Pin from "lucide-react-native/icons/pin";
import { withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { Theme } from "@/styles/theme";

const ThemedPin = withUnistyles(Pin);
const mutedPin = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/**
 * Marks a pinned row. It is deliberately not a button: the row stays the only
 * press target, and the glyph is announced with the row for screen readers.
 */
export function SidebarPinnedIndicator({ testID }: { testID?: string }) {
  const { t } = useTranslation();
  return (
    <View
      pointerEvents="none"
      accessibilityRole="image"
      accessibilityLabel={t("sidebar.pinned.title")}
      testID={testID}
    >
      <ThemedPin size={12} uniProps={mutedPin} />
    </View>
  );
}
