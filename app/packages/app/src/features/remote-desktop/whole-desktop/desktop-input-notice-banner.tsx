import { Text, View } from "react-native";
import type { StreamInputNotice } from "@getpaseo/protocol/remote-desktop";
import { desktopInputNoticeText } from "./desktop-input-notice";
import { styles } from "./styles";

/** The one visible explanation for a paused Windows desktop. */
export function DesktopInputNotice({ notice }: { notice: StreamInputNotice | null }) {
  if (!notice) return null;
  return (
    <View style={styles.inputNotice} testID="desktop-input-notice">
      <Text
        style={styles.inputNoticeText}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        {desktopInputNoticeText(notice)}
      </Text>
    </View>
  );
}
