import React from "react";
import { Image, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";
import type { DemoVideo } from "./demo";
import { resolveDemoImage } from "./demo-media";

/**
 * Native clients show the video's poster. Playing release media inline needs a
 * browser or desktop surface; the captioned steps carry the same walkthrough.
 */
export function DemoVideoPlayer({ video }: { video: DemoVideo; reducedMotion: boolean }) {
  const { t } = useTranslation();
  const source = resolveDemoImage(video.poster);
  return (
    <View style={styles.root}>
      {source ? (
        <Image
          source={source}
          accessibilityLabel={video.alt}
          resizeMode="contain"
          style={styles.poster}
        />
      ) : null}
      <Text style={settingsStyles.rowHint}>
        {t(
          "The demo video plays in Amble desktop or a browser. The steps below show the same walkthrough.",
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[2], minWidth: 0 },
  poster: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
  },
}));
