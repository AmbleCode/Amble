import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { StorePlatform } from "@getpaseo/protocol/store-submission";
import { Button } from "@/components/ui/button";
import { openExternalUrl } from "@/utils/open-external-url";

export function ScreenshotGuide({ platform }: { platform: StorePlatform }) {
  const { t } = useTranslation();
  const [linkFailed, setLinkFailed] = useState(false);
  const openGuide = useCallback(() => {
    setLinkFailed(false);
    void openExternalUrl(
      `https://docs.fastlane.tools/getting-started/${platform}/screenshots/`,
    ).catch(() => setLinkFailed(true));
  }, [platform]);
  return (
    <View style={styles.body} testID="store-publish-screenshot-guide">
      <Text accessibilityRole="header" style={styles.title}>
        {t("storePublish.screenshots.prepare")}
      </Text>
      {platform === "ios" ? (
        <>
          <Text style={styles.text}>{t("storePublish.screenshots.iosOne")}</Text>
          <Text style={styles.text}>{t("storePublish.screenshots.iosTwo")}</Text>
        </>
      ) : (
        <>
          <Text style={styles.text}>{t("storePublish.screenshots.androidOne")}</Text>
          <Text style={styles.text}>{t("storePublish.screenshots.androidTwo")}</Text>
          <Text style={styles.text}>{t("storePublish.screenshots.androidThree")}</Text>
        </>
      )}
      <Text style={styles.text}>{t("storePublish.screenshots.preview")}</Text>
      <Button
        variant="ghost"
        size="sm"
        onPress={openGuide}
        style={styles.link}
        testID="store-publish-screenshot-docs"
      >
        {t("storePublish.screenshots.openGuide")}
      </Button>
      {linkFailed ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          {t("storePublish.screenshots.linkFailed")}
        </Text>
      ) : null}
      <Text accessibilityRole="header" style={styles.title}>
        {t("storePublish.screenshots.captureFrame")}
      </Text>
      <Text style={styles.text}>{t("storePublish.screenshots.captureText")}</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {t("storePublish.screenshots.reviewUse")}
      </Text>
      <Text style={styles.text}>
        {platform === "ios"
          ? t("storePublish.screenshots.reviewIos")
          : t("storePublish.screenshots.reviewAndroid")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  link: { alignSelf: "flex-start" },
}));
