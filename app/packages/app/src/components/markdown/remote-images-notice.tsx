import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

/**
 * Tells the person a document's web images were not requested, and lets them load
 * them. Nothing is remembered: closing and reopening the document blocks them again.
 */
export function RemoteImagesNotice({ count, onLoad }: { count: number; onLoad: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.notice} role="status" testID="markdown-remote-images-notice">
      <Text style={styles.text}>{t("documentTools.remoteImages.notice", { count })}</Text>
      <Button
        variant="secondary"
        size="sm"
        onPress={onLoad}
        accessibilityLabel={t("documentTools.remoteImages.loadLabel", { count })}
        testID="markdown-remote-images-load"
      >
        {t("documentTools.remoteImages.load")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  notice: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    marginBottom: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  text: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
