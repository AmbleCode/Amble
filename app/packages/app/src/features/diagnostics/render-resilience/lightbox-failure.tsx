import { Text } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import X from "lucide-react-native/icons/x";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";

/**
 * A failed image drops its viewport and its actions, so Close has to stay reachable here.
 */
export function LightboxFailure({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Text style={styles.errorText}>{t("message.attachments.imageLoadFailed")}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("message.attachments.closeImage")}
        onPress={onClose}
        testID="attachment-lightbox-close"
      >
        <X size={18} color={styles.errorText.color} />
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  errorText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
}));
